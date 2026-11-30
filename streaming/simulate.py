#!/usr/bin/env python3
"""SCADA historian simulator -> Zerobus -> pdm_raw_sensor_events.

Emits realistic telemetry for the 7 live-monitored assets. The hero asset
(MRS4-IDFANE, Marsh Creek Unit 4 ID Fan East) carries an engineered decline:
bearing temperature climbing 158 -> 168 F over the trailing 12 days, vibration
rising toward its 0.30 in/s warning, and an anomalous motor-current signature.
Everything else reads healthy.

Modes:
  backfill  seed history (default 14 days at 10-min cadence), fast ingest
  live      continuous tail at a demo cadence (default every 3s)
  both      backfill then live

Run from project root:
  .venv/bin/python streaming/simulate.py --mode backfill
  .venv/bin/python streaming/simulate.py --mode live --live-seconds 600
"""
import os
import math
import time
import random
import argparse
from datetime import datetime, timezone, timedelta
from dotenv import load_dotenv
from zerobus.sdk.sync import ZerobusSdk
from zerobus.sdk.shared import (
    RecordType, StreamConfigurationOptions, TableProperties, AckCallback,
)

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))
random.seed(7)

HERO = "MRS4-IDFANE"
DRIFT_DAYS = 12.0
DRIFT_LO, DRIFT_HI = 158.0, 168.0
DRIFT_RATE = (DRIFT_HI - DRIFT_LO) / DRIFT_DAYS  # ~0.83 F/day

ABBR = {"bearing_temp": "BRGTEMP", "vibration": "VIB", "motor_current": "MOTAMP",
        "oil_temp": "OILTEMP", "load": "LOAD", "speed": "SPEED"}

# asset_id -> (kind, capacity_mw, source, flag)
ASSETS = {
    "MRS4-IDFANE": ("motor", 610, "Plant Historian", "hero"),
    "MRS4-BFPA":    ("motor", 610, "Plant Historian", "mild"),
    "HBR2-IDFANE":  ("motor", 295, "Plant Historian", None),
    "PNY2-CTG":     ("turbine", 310, "Plant Historian", None),
    "CYP3-TG":      ("turbine", 175, "Plant Historian", None),
    "HRN1-HTG":     ("turbine", 84, "Plant Historian", None),
    "OAK1-CTG":     ("turbine", 95, "Plant Historian", "vibration"),
}
MEASURES = {
    "motor":   ["bearing_temp", "vibration", "motor_current", "oil_temp", "load"],
    "turbine": ["bearing_temp", "vibration", "oil_temp", "speed", "load"],
}


def load_mw(cap, t):
    hour = t.hour + t.minute / 60.0
    base, amp = 0.6 * cap, 0.28 * cap
    v = base + amp * math.sin(2 * math.pi * (hour - 6) / 24.0) + random.gauss(0, 0.02 * cap)
    return max(0.2 * cap, min(cap, v))


def value_for(asset_id, measure, t, now, ld):
    kind, cap, src, flag = ASSETS[asset_id]
    days_ago = (now - t).total_seconds() / 86400.0  # 0 now, + in past, - in future
    hero = flag == "hero"
    if measure == "load":
        return round(ld, 1)
    if measure == "speed":
        base = 128 if asset_id == "HRN1-HTG" else 3600
        return round(base + random.gauss(0, 8), 1)
    if measure == "bearing_temp":
        if hero:
            drift = max(DRIFT_LO, DRIFT_LO + DRIFT_RATE * (DRIFT_DAYS - days_ago))
            return round(drift + 0.012 * (ld - 0.6 * cap) + random.gauss(0, 0.4), 2)
        base = 150 if kind == "motor" else 162
        return round(base + 0.008 * (ld - 0.6 * cap) + random.gauss(0, 1.0), 2)
    if measure == "vibration":
        if hero:
            v = 0.14 + 0.0115 * max(0, DRIFT_DAYS - days_ago) + random.gauss(0, 0.012)
            if random.random() < 0.06:
                v += 0.05
            return round(max(0.05, v), 3)
        if flag == "vibration":
            v = 0.20 + random.gauss(0, 0.02) + (0.08 if random.random() < 0.05 else 0)
            return round(max(0.05, v), 3)
        return round(max(0.05, 0.11 + random.gauss(0, 0.02)), 3)
    if measure == "motor_current":
        nominal = 118.0
        v = nominal + random.gauss(0, 2.0)
        if hero:
            v += random.gauss(0, 2.5)
            if random.random() < 0.08:
                v += 15  # intermittent drag spike
        return round(v, 2)
    if measure == "oil_temp":
        if hero:
            return round(142 + 0.2 * max(0, DRIFT_DAYS - days_ago) + random.gauss(0, 0.8), 2)
        base = 132 if kind == "motor" else 138
        return round(base + random.gauss(0, 1.2), 2)
    return 0.0


def make_records(t, now):
    recs = []
    for asset_id, (kind, cap, src, flag) in ASSETS.items():
        ld = load_mw(cap, t)
        for m in MEASURES[kind]:
            recs.append({
                "tag_name": f"{asset_id}-{ABBR[m]}",
                "asset_id": asset_id,
                "measure_type": m,
                "event_time_micros": int(t.timestamp() * 1_000_000),
                "value": float(value_for(asset_id, m, t, now, ld)),
                "quality": "Uncertain" if random.random() < 0.01 else "Good",
                "source": src,
            })
    return recs


class Acks(AckCallback):
    def __init__(self):
        self.errors = 0
    def on_ack(self, offset: int) -> None:
        pass
    def on_error(self, offset: int, message: str) -> None:
        self.errors += 1
        print(f"  ACK error at {offset}: {message}")


def open_stream():
    sdk = ZerobusSdk(os.environ["ZEROBUS_SERVER_ENDPOINT"], os.environ["DATABRICKS_WORKSPACE_URL"])
    opts = StreamConfigurationOptions(record_type=RecordType.JSON, ack_callback=Acks())
    props = TableProperties(os.environ["ZEROBUS_TABLE_NAME"])
    return sdk.create_stream(os.environ["DATABRICKS_CLIENT_ID"],
                             os.environ["DATABRICKS_CLIENT_SECRET"], props, opts)


def backfill(days, step_min):
    now = datetime.now(timezone.utc)
    start = now - timedelta(days=days)
    stream = open_stream()
    n = 0
    try:
        t = start
        step = timedelta(minutes=step_min)
        while t <= now:
            for r in make_records(t, now):
                stream.ingest_record_nowait(r)
                n += 1
            if n % 2000 < len(ASSETS) * 5:
                stream.flush()
            t += step
        stream.flush()
        print(f"OK backfill: {n} records over {days} days at {step_min}-min cadence")
    finally:
        stream.close()


def live(seconds, interval):
    stream = open_stream()
    n = 0
    end = time.time() + seconds
    try:
        while time.time() < end:
            now = datetime.now(timezone.utc)
            for r in make_records(now, now):
                stream.ingest_record_nowait(r)
                n += 1
            stream.flush()
            print(f"  live tick: {n} records sent (hero bearing ~{value_for(HERO,'bearing_temp',now,now,0.6*610):.1f}F)")
            time.sleep(interval)
        print(f"OK live: {n} records over {seconds}s")
    finally:
        stream.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["backfill", "live", "both"], default="both")
    ap.add_argument("--days", type=float, default=14)
    ap.add_argument("--step-min", type=float, default=10)
    ap.add_argument("--live-seconds", type=float, default=300)
    ap.add_argument("--live-interval", type=float, default=3)
    args = ap.parse_args()
    if args.mode in ("backfill", "both"):
        backfill(args.days, args.step_min)
    if args.mode in ("live", "both"):
        live(args.live_seconds, args.live_interval)


if __name__ == "__main__":
    main()
