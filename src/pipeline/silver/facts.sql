-- Silver facts: typed and validated. Work orders change state (open -> closed) across exports,
-- so AUTO CDC keeps the latest version of each order.

-- Work orders
CREATE TEMPORARY VIEW work_orders_typed (
  CONSTRAINT valid_wo_type EXPECT (wo_type IN ('PM','Corrective','Emergency')) ON VIOLATION DROP ROW,
  CONSTRAINT closed_after_open EXPECT (close_date IS NULL OR close_date >= open_date),
  CONSTRAINT non_negative_cost EXPECT (cost >= 0)
) AS
SELECT wo_id, asset_id, unit_id, wo_type, CAST(open_date AS DATE) AS open_date,
       CAST(close_date AS DATE) AS close_date, CAST(labor_hours AS DOUBLE) AS labor_hours,
       CAST(cost AS DOUBLE) AS cost, failure_code, description, _file_ts
FROM STREAM(pdm_bronze_work_orders);

CREATE OR REFRESH STREAMING TABLE pdm_fact_work_order (
  wo_id        STRING NOT NULL COMMENT 'Work order natural key',
  asset_id     STRING COMMENT 'Asset the work order was performed on',
  unit_id      STRING COMMENT 'Unit the asset belongs to',
  wo_type      STRING COMMENT 'PM (preventive), Corrective, or Emergency',
  open_date    DATE   COMMENT 'Date the work order was opened',
  close_date   DATE   COMMENT 'Date the work order was closed (NULL while open)',
  labor_hours  DOUBLE COMMENT 'Total labor hours charged',
  cost         DOUBLE COMMENT 'Total work order cost in USD (labor + parts)',
  failure_code STRING COMMENT 'Failure mode code, e.g. BRG-WEAR (NULL for PM)',
  description  STRING COMMENT 'Short work order description',
  CONSTRAINT pdm_pk_wo PRIMARY KEY (wo_id),
  CONSTRAINT pdm_fk_wo_asset FOREIGN KEY (asset_id) REFERENCES pdm_dim_asset
)
COMMENT 'Maintenance work order history from the CMMS; drives reactive percent and MTBF';

CREATE FLOW work_orders_cdc AS AUTO CDC INTO pdm_fact_work_order
FROM STREAM(work_orders_typed) KEYS (wo_id) SEQUENCE BY _file_ts
COLUMNS * EXCEPT (_file_ts) STORED AS SCD TYPE 1;

-- Outages
CREATE TEMPORARY VIEW outages_typed (
  CONSTRAINT ends_after_start EXPECT (end_ts > start_ts) ON VIOLATION DROP ROW
) AS
SELECT event_id, unit_id, asset_id, CAST(start_ts AS TIMESTAMP) AS start_ts, CAST(end_ts AS TIMESTAMP) AS end_ts,
       CAST(forced AS BOOLEAN) AS forced, CAST(mw_lost AS DOUBLE) AS mw_lost, cause, _file_ts
FROM STREAM(pdm_bronze_outages);

CREATE OR REFRESH STREAMING TABLE pdm_fact_outage (
  event_id STRING NOT NULL COMMENT 'Outage event natural key',
  unit_id  STRING COMMENT 'Unit affected',
  asset_id STRING COMMENT 'Asset responsible for the outage, if known',
  start_ts TIMESTAMP COMMENT 'Outage start time',
  end_ts   TIMESTAMP COMMENT 'Outage end time',
  forced   BOOLEAN COMMENT 'True if forced (unplanned), false if planned',
  mw_lost  DOUBLE COMMENT 'Capacity lost during the outage in MW',
  cause    STRING COMMENT 'Outage cause description',
  CONSTRAINT pdm_pk_outage PRIMARY KEY (event_id),
  CONSTRAINT pdm_fk_outage_unit FOREIGN KEY (unit_id) REFERENCES pdm_dim_unit
)
COMMENT 'Unit outage and trip events; drives WEFOR, net capacity factor, and trips';

CREATE FLOW outages_cdc AS AUTO CDC INTO pdm_fact_outage
FROM STREAM(outages_typed) KEYS (event_id) SEQUENCE BY _file_ts
COLUMNS * EXCEPT (_file_ts) STORED AS SCD TYPE 1;

-- Planned maintenance schedule
CREATE TEMPORARY VIEW maint_schedule_typed AS
SELECT schedule_id, unit_id, CAST(start_date AS DATE) AS start_date, CAST(end_date AS DATE) AS end_date,
       outage_type, scope, _file_ts
FROM STREAM(pdm_bronze_maint_schedule);

CREATE OR REFRESH STREAMING TABLE pdm_fact_maint_schedule (
  schedule_id STRING NOT NULL COMMENT 'Planned maintenance schedule natural key',
  unit_id     STRING COMMENT 'Unit scheduled for maintenance',
  start_date  DATE   COMMENT 'Planned outage start',
  end_date    DATE   COMMENT 'Planned outage end',
  outage_type STRING COMMENT 'Major, Minor, or Inspection',
  scope       STRING COMMENT 'Scope of planned work',
  CONSTRAINT pdm_pk_schedule PRIMARY KEY (schedule_id),
  CONSTRAINT pdm_fk_schedule_unit FOREIGN KEY (unit_id) REFERENCES pdm_dim_unit
)
COMMENT 'Planned maintenance outage schedule';

CREATE FLOW maint_schedule_cdc AS AUTO CDC INTO pdm_fact_maint_schedule
FROM STREAM(maint_schedule_typed) KEYS (schedule_id) SEQUENCE BY _file_ts
COLUMNS * EXCEPT (_file_ts) STORED AS SCD TYPE 1;
