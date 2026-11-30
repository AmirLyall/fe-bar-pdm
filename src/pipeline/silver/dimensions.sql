-- Silver dimensions: typed, validated, deduplicated to the latest export per key (AUTO CDC SCD1).
-- Primary/foreign keys are declared so Genie and BI tools can infer joins.

-- Stations
CREATE TEMPORARY VIEW stations_typed (
  CONSTRAINT valid_fuel EXPECT (fuel_type IN ('Coal','Gas','Hydro')) ON VIOLATION DROP ROW
) AS
SELECT station_id, station_name, fuel_type, region,
       CAST(nameplate_mw AS DOUBLE) AS nameplate_mw, CAST(commission_year AS INT) AS commission_year, _file_ts
FROM STREAM(pdm_bronze_stations);

CREATE OR REFRESH STREAMING TABLE pdm_dim_station (
  station_id      STRING NOT NULL COMMENT 'Station natural key, e.g. MARSH',
  station_name    STRING COMMENT 'Generating station name',
  fuel_type       STRING COMMENT 'Primary fuel: Coal, Gas, or Hydro',
  region          STRING COMMENT 'Service region',
  nameplate_mw    DOUBLE COMMENT 'Total station nameplate capacity in MW',
  commission_year INT    COMMENT 'Year the station entered service',
  CONSTRAINT pdm_pk_station PRIMARY KEY (station_id)
)
COMMENT 'Lowcountry Power & Light generating stations in the predictive maintenance fleet';

CREATE FLOW stations_cdc AS AUTO CDC INTO pdm_dim_station
FROM STREAM(stations_typed) KEYS (station_id) SEQUENCE BY _file_ts
COLUMNS * EXCEPT (_file_ts) STORED AS SCD TYPE 1;

-- Units
CREATE TEMPORARY VIEW units_typed (
  CONSTRAINT positive_capacity EXPECT (capacity_mw > 0)
) AS
SELECT unit_id, station_id, unit_name, CAST(unit_num AS INT) AS unit_num, unit_type,
       CAST(capacity_mw AS DOUBLE) AS capacity_mw, CAST(in_service_date AS DATE) AS in_service_date, _file_ts
FROM STREAM(pdm_bronze_units);

CREATE OR REFRESH STREAMING TABLE pdm_dim_unit (
  unit_id         STRING NOT NULL COMMENT 'Unit natural key, e.g. MARSH-U4',
  station_id      STRING COMMENT 'Parent station',
  unit_name       STRING COMMENT 'Display name, e.g. Marsh Creek Unit 4',
  unit_num        INT    COMMENT 'Unit number within the station',
  unit_type       STRING COMMENT 'Coal, Gas, or Hydro',
  capacity_mw     DOUBLE COMMENT 'Unit net capacity in MW',
  in_service_date DATE   COMMENT 'Date the unit entered service',
  CONSTRAINT pdm_pk_unit PRIMARY KEY (unit_id),
  CONSTRAINT pdm_fk_unit_station FOREIGN KEY (station_id) REFERENCES pdm_dim_station
)
COMMENT 'Generating units within each station';

CREATE FLOW units_cdc AS AUTO CDC INTO pdm_dim_unit
FROM STREAM(units_typed) KEYS (unit_id) SEQUENCE BY _file_ts
COLUMNS * EXCEPT (_file_ts) STORED AS SCD TYPE 1;

-- Assets
CREATE TEMPORARY VIEW assets_typed (
  CONSTRAINT valid_criticality EXPECT (criticality_score BETWEEN 0 AND 100)
) AS
SELECT asset_id, unit_id, asset_tag, asset_name, asset_class,
       CAST(criticality_score AS INT) AS criticality_score, manufacturer, model,
       CAST(install_date AS DATE) AS install_date, _file_ts
FROM STREAM(pdm_bronze_assets);

CREATE OR REFRESH STREAMING TABLE pdm_dim_asset (
  asset_id          STRING NOT NULL COMMENT 'Asset natural key; equals the historian asset tag, e.g. MRS4-IDFANE',
  unit_id           STRING COMMENT 'Parent unit',
  asset_tag         STRING COMMENT 'Historian / EAM asset tag',
  asset_name        STRING COMMENT 'Display name, e.g. ID Fan East',
  asset_class       STRING COMMENT 'Equipment class, e.g. ID Fan, Boiler Feed Pump',
  criticality_score INT    COMMENT 'Asset criticality 0-100; higher is more critical to availability',
  manufacturer      STRING COMMENT 'Equipment manufacturer',
  model             STRING COMMENT 'Equipment model',
  install_date      DATE   COMMENT 'Asset installation date',
  CONSTRAINT pdm_pk_asset PRIMARY KEY (asset_id),
  CONSTRAINT pdm_fk_asset_unit FOREIGN KEY (unit_id) REFERENCES pdm_dim_unit
)
COMMENT 'Rotating and critical assets tracked for predictive maintenance (EAM asset register)';

CREATE FLOW assets_cdc AS AUTO CDC INTO pdm_dim_asset
FROM STREAM(assets_typed) KEYS (asset_id) SEQUENCE BY _file_ts
COLUMNS * EXCEPT (_file_ts) STORED AS SCD TYPE 1;

-- Sensors
CREATE TEMPORARY VIEW sensors_typed (
  CONSTRAINT warn_below_alarm EXPECT (warn_threshold IS NULL OR warn_threshold < alarm_threshold)
) AS
SELECT sensor_id, asset_id, tag_name, measure_type, unit_of_measure, historian_source,
       CAST(warn_threshold AS DOUBLE) AS warn_threshold, CAST(alarm_threshold AS DOUBLE) AS alarm_threshold, _file_ts
FROM STREAM(pdm_bronze_sensors);

CREATE OR REFRESH STREAMING TABLE pdm_dim_sensor (
  sensor_id        STRING NOT NULL COMMENT 'Sensor natural key / historian point name',
  asset_id         STRING COMMENT 'Monitored asset',
  tag_name         STRING COMMENT 'Historian tag streamed from the source system',
  measure_type     STRING COMMENT 'bearing_temp, vibration, motor_current, oil_temp, load, speed',
  unit_of_measure  STRING COMMENT 'Engineering unit, e.g. degF, in/s, A, MW',
  historian_source STRING COMMENT 'Source historian',
  warn_threshold   DOUBLE COMMENT 'Value at which the point enters warning (NULL if none)',
  alarm_threshold  DOUBLE COMMENT 'Value at which the point enters alarm (NULL if none)',
  CONSTRAINT pdm_pk_sensor PRIMARY KEY (sensor_id),
  CONSTRAINT pdm_fk_sensor_asset FOREIGN KEY (asset_id) REFERENCES pdm_dim_asset
)
COMMENT 'Historian point registry mapping instrumented assets to their streaming tags';

CREATE FLOW sensors_cdc AS AUTO CDC INTO pdm_dim_sensor
FROM STREAM(sensors_typed) KEYS (sensor_id) SEQUENCE BY _file_ts
COLUMNS * EXCEPT (_file_ts) STORED AS SCD TYPE 1;
