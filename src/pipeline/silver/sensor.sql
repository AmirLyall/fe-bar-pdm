-- Silver telemetry. Zerobus lands raw readings in pdm_raw_sensor_events (outside the pipeline,
-- because Zerobus writes to a plain Delta table). Here we type, validate, and roll up hourly.

CREATE OR REFRESH STREAMING TABLE pdm_silver_sensor_readings (
  CONSTRAINT known_asset EXPECT (asset_id IS NOT NULL) ON VIOLATION DROP ROW,
  CONSTRAINT good_quality EXPECT (quality = 'Good') ON VIOLATION DROP ROW,
  CONSTRAINT plausible_value EXPECT (value BETWEEN -50 AND 10000) ON VIOLATION DROP ROW
)
CLUSTER BY (asset_id, event_ts)
COMMENT 'Validated historian readings: typed timestamps, Good-quality only'
AS SELECT
  tag_name, asset_id, measure_type,
  timestamp_micros(event_time_micros) AS event_ts,
  value, quality, source
FROM STREAM(${raw_sensor_table});

CREATE OR REFRESH MATERIALIZED VIEW pdm_silver_sensor_features
COMMENT 'Hourly aligned sensor features per asset; feeds the ML model and the gold health snapshot'
AS SELECT
  asset_id,
  date_trunc('HOUR', event_ts) AS window_start,
  round(avg(CASE WHEN measure_type = 'bearing_temp'  THEN value END), 2) AS bearing_temp_avg,
  round(max(CASE WHEN measure_type = 'bearing_temp'  THEN value END), 2) AS bearing_temp_max,
  round(avg(CASE WHEN measure_type = 'vibration'     THEN value END), 3) AS vibration_avg,
  round(max(CASE WHEN measure_type = 'vibration'     THEN value END), 3) AS vibration_max,
  round(avg(CASE WHEN measure_type = 'motor_current' THEN value END), 2) AS motor_current_avg,
  round(stddev(CASE WHEN measure_type = 'motor_current' THEN value END), 3) AS motor_current_std,
  round(avg(CASE WHEN measure_type = 'oil_temp'      THEN value END), 2) AS oil_temp_avg,
  round(avg(CASE WHEN measure_type = 'load'          THEN value END), 1) AS load_avg,
  round(avg(CASE WHEN measure_type = 'speed'         THEN value END), 1) AS speed_avg,
  count(*) AS n_readings
FROM pdm_silver_sensor_readings
GROUP BY asset_id, date_trunc('HOUR', event_ts);
