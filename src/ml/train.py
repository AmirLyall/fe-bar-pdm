# Databricks notebook source
# MAGIC %md
# MAGIC # Train and register the PdM models
# MAGIC
# MAGIC Two models, both registered to Unity Catalog with a `@prod` alias:
# MAGIC
# MAGIC | Model | Type | Answers |
# MAGIC |---|---|---|
# MAGIC | `pdm_failure_prob` | GradientBoosting classifier | Probability the asset fails in the next 30 days |
# MAGIC | `pdm_anomaly` | IsolationForest (unsupervised) | How unusual today's sensor signature is vs the fleet |
# MAGIC
# MAGIC Remaining useful life is computed at scoring time from the bearing-temperature trend
# MAGIC (days until the alarm threshold), because it is physics, not something to learn.
# MAGIC
# MAGIC **Why a synthetic labeled set:** the fleet has 14 days of telemetry on 7 assets and a
# MAGIC handful of bearing failures, which is far too few labels. The classifier is trained on a
# MAGIC physics-informed set spanning the degradation space. In production this is replaced by
# MAGIC historian history joined to failure-coded work orders (`BRG-WEAR`, `VIB-HIGH`, ...).

# COMMAND ----------

# MAGIC %pip install -q scikit-learn==1.5.2 "mlflow[databricks]>=3.1"

# COMMAND ----------

dbutils.library.restartPython()

# COMMAND ----------

dbutils.widgets.text("catalog", "alyall")
dbutils.widgets.text("schema", "lowcountry_pdm")
dbutils.widgets.text("experiment", "")
CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
FAIL_MODEL = f"{CATALOG}.{SCHEMA}.pdm_failure_prob"
ANOM_MODEL = f"{CATALOG}.{SCHEMA}.pdm_anomaly"

import json
import numpy as np
import pandas as pd
import mlflow
from mlflow.models import infer_signature
from mlflow.tracking import MlflowClient
from sklearn.ensemble import GradientBoostingClassifier, IsolationForest
from sklearn.model_selection import train_test_split
from sklearn.metrics import roc_auc_score, average_precision_score

mlflow.set_registry_uri("databricks-uc")
mlflow.set_experiment(dbutils.widgets.get("experiment"))
client = MlflowClient(registry_uri="databricks-uc")

# COMMAND ----------
# MAGIC %md
# MAGIC ## Failure-probability classifier

# COMMAND ----------

FAIL_FEATURES = ["bearing_temp", "bearing_roc", "vibration", "motor_std", "oil_temp"]

rng = np.random.default_rng(7)
N = 6000
X = pd.DataFrame({
    "bearing_temp": rng.uniform(145, 200, N),   # degF
    "bearing_roc":  rng.uniform(-0.2, 1.5, N),  # degF per day
    "vibration":    rng.uniform(0.08, 0.50, N), # in/s
    "motor_std":    rng.uniform(0.3, 12.0, N),  # A, hourly std dev
    "oil_temp":     rng.uniform(125, 162, N),   # degF
})
# A rising, hot bearing with high vibration and erratic current is the classic pre-failure signature.
logit = (-4.0 + 5.0 * X.bearing_roc + 0.12 * (X.bearing_temp - 160)
         + 10.0 * (X.vibration - 0.25) + 0.25 * (X.motor_std - 3.0)
         + 0.04 * (X.oil_temp - 140) + rng.normal(0, 0.5, N))
y = (rng.uniform(0, 1, N) < 1 / (1 + np.exp(-logit))).astype(int)
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.25, random_state=7, stratify=y)
print(f"positives: {int(y.sum())} of {N} ({y.mean():.1%})")

params = {"n_estimators": 200, "max_depth": 3, "learning_rate": 0.08}
with mlflow.start_run(run_name="failure_prob"):
    clf = GradientBoostingClassifier(random_state=7, **params).fit(X_train, y_train)
    p_test = clf.predict_proba(X_test)[:, 1]
    metrics = {"val_auc": roc_auc_score(y_test, p_test), "val_avg_precision": average_precision_score(y_test, p_test)}
    mlflow.log_params(params)
    mlflow.log_metrics(metrics)
    info = mlflow.sklearn.log_model(clf, name="model",
                                    signature=infer_signature(X_train, clf.predict_proba(X_train)[:, 1]),
                                    input_example=X_train.head(3), registered_model_name=FAIL_MODEL)
fail_version = info.registered_model_version
print({k: round(v, 4) for k, v in metrics.items()}, "version", fail_version)
print(pd.Series(clf.feature_importances_, index=FAIL_FEATURES).sort_values(ascending=False).round(3).to_string())

# COMMAND ----------
# MAGIC %md
# MAGIC ## Anomaly detector
# MAGIC Trained on the fleet's real daily sensor features from silver, so "normal" is this fleet's normal.

# COMMAND ----------

ANOM_FEATURES = ["bearing_temp", "vibration", "motor_std", "oil_temp", "bearing_var"]
daily = spark.sql(f"""
  SELECT asset_id, date_trunc('DAY', window_start) AS day,
    avg(bearing_temp_avg) AS bearing_temp, avg(vibration_avg) AS vibration,
    avg(coalesce(motor_current_std, 0)) AS motor_std, avg(oil_temp_avg) AS oil_temp,
    stddev(bearing_temp_avg) AS bearing_var
  FROM {CATALOG}.{SCHEMA}.pdm_silver_sensor_features
  GROUP BY ALL
""").toPandas().dropna()
print(f"training rows: {len(daily)} asset-days across {daily.asset_id.nunique()} assets")

with mlflow.start_run(run_name="anomaly"):
    iso = IsolationForest(n_estimators=200, contamination=0.08, random_state=7).fit(daily[ANOM_FEATURES])
    raw = iso.score_samples(daily[ANOM_FEATURES])
    mlflow.log_params({"n_estimators": 200, "contamination": 0.08, "train_rows": len(daily)})
    # Store the training score range so scoring can normalise to 0..1 consistently
    mlflow.log_metrics({"train_score_min": float(raw.min()), "train_score_max": float(raw.max())})
    info_a = mlflow.sklearn.log_model(iso, name="model", signature=infer_signature(daily[ANOM_FEATURES], raw),
                                      input_example=daily[ANOM_FEATURES].head(3), registered_model_name=ANOM_MODEL)
anom_version = info_a.registered_model_version
print("anomaly version", anom_version)

# COMMAND ----------
# MAGIC %md
# MAGIC ## Promote to @prod

# COMMAND ----------

client.set_registered_model_alias(FAIL_MODEL, "prod", fail_version)
client.set_registered_model_alias(ANOM_MODEL, "prod", anom_version)
for name in (FAIL_MODEL, ANOM_MODEL):
    print(name, "@prod ->", client.get_model_version_by_alias(name, "prod").version)

dbutils.notebook.exit(json.dumps({"fail_version": fail_version, "anom_version": anom_version,
                                  **{k: round(float(v), 4) for k, v in metrics.items()}}))
