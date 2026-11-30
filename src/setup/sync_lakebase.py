# Databricks notebook source
# MAGIC %md
# MAGIC # Refresh the Lakebase snapshot syncs
# MAGIC
# MAGIC Gold asset health and work orders sync to Lakebase in SNAPSHOT mode, which only refreshes
# MAGIC when its sync pipeline runs. This task runs after the pipeline publishes gold so the app
# MAGIC sees the new scores. (The telemetry table syncs continuously and needs nothing here.)
# MAGIC
# MAGIC The bundle doesn't expose each synced table's pipeline id, so we look it up from the
# MAGIC synced table's status, start an update, and wait for it to finish.

# COMMAND ----------

import time
from databricks.sdk import WorkspaceClient

w = WorkspaceClient()
SNAPSHOT_TABLES = ["lowcountry_pdm_lb.public.pdm_gold_asset_health", "lowcountry_pdm_lb.public.pdm_fact_work_order"]

def sync_pipeline_id(table: str) -> str:
    st = w.api_client.do("GET", f"/api/2.0/postgres/synced_tables/{table}")
    return st["status"]["pipeline_id"]

# Start all syncs first, then wait, so they run in parallel
updates = {}
for t in SNAPSHOT_TABLES:
    pid = sync_pipeline_id(t)
    updates[t] = (pid, w.pipelines.start_update(pid).update_id)
    print(f"started {t} (pipeline {pid})")

for t, (pid, uid) in updates.items():
    while True:
        state = w.pipelines.get_update(pid, uid).update.state.value
        if state in ("COMPLETED", "FAILED", "CANCELED"):
            break
        time.sleep(15)
    print(f"{t}: {state}")
    if state != "COMPLETED":
        raise RuntimeError(f"Lakebase sync for {t} ended {state}")
