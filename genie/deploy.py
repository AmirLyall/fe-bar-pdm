#!/usr/bin/env python3
"""Create or update the PdM Genie space from genie_space.json.

The space id is kept in genie/space_id.txt so reruns update in place.
Usage: python genie/deploy.py [--profile sled-workspace] [--warehouse 0aea588f758c57f8]
"""
import argparse, json, os, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
ID_FILE = os.path.join(HERE, "space_id.txt")

ap = argparse.ArgumentParser()
ap.add_argument("--profile", default="sled-workspace")
ap.add_argument("--warehouse", default="0aea588f758c57f8")
args = ap.parse_args()

serialized = json.dumps(json.load(open(os.path.join(HERE, "genie_space.json"))))
body = {
    "title": "Lowcountry Power & Light Predictive Maintenance",
    "description": "Ask about asset health, failure risk, work orders, outages, and fleet reliability KPIs.",
    "warehouse_id": args.warehouse,
    "serialized_space": serialized,
}

if os.path.exists(ID_FILE):
    space_id = open(ID_FILE).read().strip()
    cmd = ["databricks", "api", "patch", f"/api/2.0/genie/spaces/{space_id}"]
else:
    me = json.loads(subprocess.run(["databricks", "current-user", "me", "-p", args.profile, "-o", "json"],
                                   capture_output=True, text=True, check=True).stdout)["userName"]
    body["parent_path"] = f"/Workspace/Users/{me}"
    cmd = ["databricks", "api", "post", "/api/2.0/genie/spaces"]

out = subprocess.run(cmd + ["-p", args.profile, "--json", json.dumps(body)], capture_output=True, text=True)
if out.returncode != 0:
    raise SystemExit(out.stderr or out.stdout)
space_id = json.loads(out.stdout)["space_id"]
open(ID_FILE, "w").write(space_id + "\n")
print("Genie space", space_id)
