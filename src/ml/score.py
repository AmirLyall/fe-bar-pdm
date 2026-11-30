# Databricks notebook source
# MAGIC %md
# MAGIC # Score instrumented assets with the @prod models
# MAGIC
# MAGIC Runs between the two pipeline refreshes in the job: reads rule-based features from
# MAGIC `pdm_gold_asset_features`, writes `pdm_ml_scores`, and the next pipeline refresh joins those
# MAGIC scores into `pdm_gold_asset_health`.

# COMMAND ----------

# MAGIC %pip install -q scikit-learn==1.5.2 "mlflow[databricks]>=3.1"

# COMMAND ----------

dbutils.library.restartPython()

# COMMAND ----------

dbutils.widgets.text("catalog", "alyall")
dbutils.widgets.text("schema", "lowcountry_pdm")
CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
FQ = f"{CATALOG}.{SCHEMA}"

import json
import numpy as np
import mlflow
from mlflow.tracking import MlflowClient
from pyspark.sql import functions as F

mlflow.set_registry_uri("databricks-uc")
client = MlflowClient(registry_uri="databricks-uc")

def load_prod(name):
    mv = client.get_model_version_by_alias(name, "prod")
    return mlflow.sklearn.load_model(f"models:/{name}@prod"), mv

clf, fail_mv = load_prod(f"{FQ}.pdm_failure_prob")
iso, anom_mv = load_prod(f"{FQ}.pdm_anomaly")
anom_run = client.get_run(anom_mv.run_id).data.metrics
print("failure_prob @prod v", fail_mv.version, "| anomaly @prod v", anom_mv.version)

# COMMAND ----------

# Latest features per instrumented asset: gold for current state, silver for today's bearing variability
sdf = spark.sql(f"""
  WITH today AS (
    SELECT asset_id, stddev(bearing_temp_avg) AS bearing_var
    FROM {FQ}.pdm_silver_sensor_features
    WHERE window_start >= current_timestamp() - INTERVAL 24 HOURS
    GROUP BY asset_id
  )
  SELECT g.asset_id,
    g.bearing_temp_latest AS bearing_temp, g.bearing_temp_roc_per_day AS bearing_roc,
    g.vibration_latest AS vibration, coalesce(g.motor_current_std_recent, 0) AS motor_std,
    g.oil_temp_latest AS oil_temp, coalesce(t.bearing_var, 0) AS bearing_var,
    s.alarm_threshold AS bearing_alarm
  FROM {FQ}.pdm_gold_asset_features g
  JOIN {FQ}.pdm_dim_sensor s ON s.asset_id = g.asset_id AND s.measure_type = 'bearing_temp'
  LEFT JOIN today t ON t.asset_id = g.asset_id
  WHERE g.has_sensor
""").toPandas()

sdf["failure_prob_30d"] = clf.predict_proba(sdf[["bearing_temp", "bearing_roc", "vibration", "motor_std", "oil_temp"]])[:, 1].round(4)

# IsolationForest: lower score = more anomalous. Normalise against the training range so 1.0 = most anomalous seen.
raw = iso.score_samples(sdf[["bearing_temp", "vibration", "motor_std", "oil_temp", "bearing_var"]])
lo, hi = anom_run["train_score_min"], anom_run["train_score_max"]
sdf["anomaly_score"] = np.clip((hi - raw) / (hi - lo), 0, 1).round(3)

# Remaining useful life: days until the bearing reaches alarm at its current trend (floor the trend
# so a flat or cooling bearing reads as "not soon" rather than dividing by ~0)
sdf["predicted_ttf_days"] = ((sdf.bearing_alarm - sdf.bearing_temp) / sdf.bearing_roc.clip(lower=0.05)).clip(0, 999).round(1)

scores = (spark.createDataFrame(sdf[["asset_id", "failure_prob_30d", "anomaly_score", "predicted_ttf_days"]])
          .withColumn("model_version", F.lit(f"failure_prob v{fail_mv.version}, anomaly v{anom_mv.version}"))
          .withColumn("scored_at", F.current_timestamp()))
scores.write.mode("overwrite").saveAsTable(f"{FQ}.pdm_ml_scores")
display(scores.orderBy(F.desc("failure_prob_30d")))

# COMMAND ----------

hero = sdf[sdf.asset_id == "MRS4-IDFANE"][["failure_prob_30d", "anomaly_score", "predicted_ttf_days"]].to_dict("records")
print("hero MRS4-IDFANE:", hero)
dbutils.notebook.exit(json.dumps({"assets_scored": len(sdf), "hero": hero}))
