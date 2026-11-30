-- Gold asset health, in two steps so ML can sit in the middle:
--   pdm_gold_asset_features  rule-based risk from sensors + maintenance history (ML input)
--   pdm_gold_asset_health    features joined to the latest ML scores (what Genie, Lakebase, and the app read)
--
-- Risk = 65% sensor risk + up to 32 pts of maintenance history + 10% criticality, capped at 100.
-- Sensor risk weights bearing-temp trend highest because it is the earliest bearing-failure signal.

CREATE OR REFRESH MATERIALIZED VIEW pdm_gold_asset_features
COMMENT 'Per-asset rule-based risk inputs: recent sensor trends and maintenance signals'
AS
WITH sensor_agg AS (
  SELECT asset_id,
    regr_slope(bearing_temp_avg, unix_timestamp(window_start) / 86400.0) AS bt_roc_per_day,
    avg(CASE WHEN window_start >= current_timestamp() - INTERVAL 24 HOURS THEN bearing_temp_avg END) AS bt_recent,
    avg(CASE WHEN window_start >= current_timestamp() - INTERVAL 24 HOURS THEN vibration_avg END) AS vib_recent,
    max(vibration_max) AS vib_max_14d,
    avg(CASE WHEN window_start >= current_timestamp() - INTERVAL 24 HOURS THEN motor_current_std END) AS mc_std_recent,
    avg(CASE WHEN window_start >= current_timestamp() - INTERVAL 24 HOURS THEN oil_temp_avg END) AS oil_recent,
    avg(CASE WHEN window_start >= current_timestamp() - INTERVAL 24 HOURS THEN load_avg END) AS load_recent
  FROM pdm_silver_sensor_features
  WHERE window_start >= current_timestamp() - INTERVAL 14 DAYS
  GROUP BY asset_id
),
wo_agg AS (
  SELECT asset_id,
    sum(CASE WHEN wo_type = 'Emergency' AND close_date IS NULL THEN 1 ELSE 0 END) AS open_emergency,
    sum(CASE WHEN wo_type IN ('Corrective','Emergency') AND open_date >= date_sub(current_date(), 90) THEN 1 ELSE 0 END) AS corrective_90d,
    sum(CASE WHEN wo_type = 'Emergency' AND open_date >= date_sub(current_date(), 180) THEN 1 ELSE 0 END) AS emerg_180d,
    max(open_date) AS last_wo_date,
    count(*) AS wo_total
  FROM pdm_fact_work_order
  GROUP BY asset_id
),
scored AS (
  SELECT a.asset_id, a.unit_id, u.station_id, a.asset_name, a.asset_class, a.criticality_score,
    s.asset_id IS NOT NULL AS has_sensor,
    s.bt_roc_per_day, s.bt_recent, s.vib_recent, s.vib_max_14d, s.mc_std_recent, s.oil_recent, s.load_recent,
    coalesce(w.open_emergency, 0) AS open_emergency,
    coalesce(w.corrective_90d, 0) AS corrective_90d,
    coalesce(w.emerg_180d, 0) AS emerg_180d,
    w.last_wo_date, coalesce(w.wo_total, 0) AS wo_total,
    CASE WHEN s.asset_id IS NOT NULL THEN
      100 * (0.32 * least(1, greatest(0, coalesce(s.bt_roc_per_day, 0) / 1.0))
           + 0.24 * least(1, greatest(0, (coalesce(s.bt_recent, 150) - 150) / 35.0))
           + 0.24 * least(1, coalesce(s.vib_recent, 0) / 0.45)
           + 0.20 * least(1, coalesce(s.mc_std_recent, 0) / 8.0))
    END AS sensor_risk
  FROM pdm_dim_asset a
  JOIN pdm_dim_unit u ON a.unit_id = u.unit_id
  LEFT JOIN sensor_agg s ON a.asset_id = s.asset_id
  LEFT JOIN wo_agg w ON a.asset_id = w.asset_id
)
SELECT asset_id, unit_id, station_id, asset_name, asset_class, criticality_score, has_sensor,
  round(bt_recent, 1) AS bearing_temp_latest,
  round(bt_roc_per_day, 3) AS bearing_temp_roc_per_day,
  round(vib_recent, 3) AS vibration_latest,
  round(vib_max_14d, 3) AS vibration_max_14d,
  round(mc_std_recent, 2) AS motor_current_std_recent,
  round(oil_recent, 1) AS oil_temp_latest,
  round(load_recent, 1) AS load_latest,
  open_emergency, corrective_90d, emerg_180d, last_wo_date, wo_total,
  round(sensor_risk, 1) AS sensor_risk,
  round(least(100, 0.65 * coalesce(sensor_risk, 0)
                 + least(32, 14 * open_emergency + 4 * corrective_90d + 5 * emerg_180d)
                 + 0.10 * criticality_score)) AS risk_score
FROM scored;

CREATE OR REFRESH MATERIALIZED VIEW pdm_gold_asset_health
COMMENT 'Per-asset health snapshot: risk, health, status, sensor trends, maintenance signals, and ML predictions'
AS SELECT
  f.asset_id, f.unit_id, f.station_id, f.asset_name, f.asset_class, f.criticality_score, f.has_sensor,
  f.bearing_temp_latest, f.bearing_temp_roc_per_day, f.vibration_latest, f.vibration_max_14d,
  f.motor_current_std_recent, f.oil_temp_latest, f.load_latest,
  f.open_emergency, f.corrective_90d, f.emerg_180d, f.last_wo_date, f.wo_total, f.sensor_risk,
  coalesce(m.anomaly_score, round(coalesce(f.sensor_risk, 0) / 100.0, 3)) AS anomaly_score,
  m.predicted_ttf_days,
  m.failure_prob_30d,
  f.risk_score,
  round(100 - 0.75 * f.risk_score) AS health_score,
  CASE WHEN f.risk_score >= 70 THEN 'Needs attention'
       WHEN f.risk_score >= 45 THEN 'Warning'
       WHEN f.risk_score >= 25 THEN 'Monitor'
       ELSE 'Healthy' END AS status,
  m.model_version,
  current_timestamp() AS updated_at
FROM pdm_gold_asset_features f
LEFT JOIN pdm_ml_scores m ON f.asset_id = m.asset_id;
