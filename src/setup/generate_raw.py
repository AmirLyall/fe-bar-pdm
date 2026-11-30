# Databricks notebook source
# MAGIC %md
# MAGIC # Generate raw landing data
# MAGIC
# MAGIC Writes synthetic EAM / CMMS exports for **Lowcountry Power & Light** as JSON files into the
# MAGIC `raw` volume, one folder per entity. The Lakeflow pipeline ingests them with Auto Loader.
# MAGIC
# MAGIC Also creates the two tables that live outside the pipeline:
# MAGIC - `pdm_raw_sensor_events`: Zerobus Ingest target for streaming historian telemetry
# MAGIC - `pdm_ml_scores`: written by the ML task, joined into gold by the pipeline
# MAGIC
# MAGIC Generation is deterministic (hash based) and dated relative to today, so the hero story
# MAGIC (Marsh Creek Unit 4 ID Fan East, `MRS4-IDFANE`) is always current.

# COMMAND ----------

dbutils.widgets.text("catalog", "alyall")
dbutils.widgets.text("schema", "lowcountry_pdm")
CATALOG = dbutils.widgets.get("catalog")
SCHEMA = dbutils.widgets.get("schema")
FQ = f"`{CATALOG}`.`{SCHEMA}`"
RAW = f"/Volumes/{CATALOG}/{SCHEMA}/raw"

# COMMAND ----------

# Stations, units: small reference data authored directly
spark.sql("""
CREATE OR REPLACE TEMP VIEW stations AS SELECT * FROM VALUES
  ('MARSH',  'Marsh Creek Generating Station', 'Coal',  'Coastal',  2390, 1984, 'MRS'),
  ('HARBOR', 'Harbor Point Generating Station','Coal',  'Coastal',  1155, 1975, 'HBR'),
  ('PINEY',  'Piney Ridge Energy Center',      'Gas',   'Midlands', 1240, 2002, 'PNY'),
  ('OAKDALE','Oakdale Combustion Turbine',     'Gas',   'Upstate',    95, 1970, 'OAK'),
  ('CYPRESS','Cypress Bend Generating Station','Coal',  'Midlands',  398, 1970, 'CYP'),
  ('HERON',  'Heron Lake Hydro Station',       'Hydro', 'Midlands',   84, 1985, 'HRN')
  AS t(station_id, station_name, fuel_type, region, nameplate_mw, commission_year, code)
""")

spark.sql("""
CREATE OR REPLACE TEMP VIEW units AS SELECT * FROM VALUES
  ('MARSH-U1','MARSH','Marsh Creek Unit 1',1,'Coal',580,DATE'1983-06-01'),
  ('MARSH-U2','MARSH','Marsh Creek Unit 2',2,'Coal',540,DATE'1984-05-01'),
  ('MARSH-U3','MARSH','Marsh Creek Unit 3',3,'Coal',610,DATE'1995-04-01'),
  ('MARSH-U4','MARSH','Marsh Creek Unit 4',4,'Coal',610,DATE'2004-05-01'),
  ('HARBOR-U1','HARBOR','Harbor Point Unit 1',1,'Coal',295,DATE'1975-03-01'),
  ('HARBOR-U2','HARBOR','Harbor Point Unit 2',2,'Coal',295,DATE'1977-07-01'),
  ('HARBOR-U3','HARBOR','Harbor Point Unit 3',3,'Coal',280,DATE'1980-09-01'),
  ('HARBOR-U4','HARBOR','Harbor Point Unit 4',4,'Coal',280,DATE'1981-11-01'),
  ('PINEY-CT1','PINEY','Piney Ridge CT1',1,'Gas',310,DATE'2002-06-01'),
  ('PINEY-CT2','PINEY','Piney Ridge CT2',2,'Gas',310,DATE'2002-06-01'),
  ('PINEY-CT3','PINEY','Piney Ridge CT3',3,'Gas',310,DATE'2002-08-01'),
  ('PINEY-CT4','PINEY','Piney Ridge CT4',4,'Gas',310,DATE'2004-07-01'),
  ('OAKDALE-CT1','OAKDALE','Oakdale CT1',1,'Gas',95,DATE'1970-05-01'),
  ('CYPRESS-U3','CYPRESS','Cypress Bend Unit 3',3,'Coal',175,DATE'1970-04-01'),
  ('CYPRESS-U4','CYPRESS','Cypress Bend Unit 4',4,'Coal',175,DATE'1970-10-01'),
  ('HERON-U1','HERON','Heron Lake Unit 1',1,'Hydro',84,DATE'1985-07-01')
  AS t(unit_id, station_id, unit_name, unit_num, unit_type, capacity_mw, in_service_date)
""")

# COMMAND ----------

# Assets: expanded from a per-fuel equipment template (168 assets)
spark.sql("""
CREATE OR REPLACE TEMP VIEW assets AS
WITH tpl(fuel, class_name, abbr, crit, inst_csv) AS (
  SELECT * FROM VALUES
    ('Coal','Turbine-Generator','TG',92,':'),
    ('Coal','Boiler Feed Pump','BFP',82,'A:A,B:B'),
    ('Coal','ID Fan','IDFAN',76,'E:East,W:West'),
    ('Coal','FD Fan','FDFAN',70,'E:East,W:West'),
    ('Coal','Circulating Water Pump','CWP',64,'A:A,B:B'),
    ('Coal','Pulverizer Mill','MILL',58,'A:A,B:B,C:C'),
    ('Coal','Air Compressor','AC',48,'1:1,2:2'),
    ('Gas','Combustion Turbine-Generator','CTG',90,':'),
    ('Gas','Fuel Gas Compressor','FGC',72,'A:A'),
    ('Gas','Lube Oil Pump','LOP',60,'A:A,B:B'),
    ('Gas','Inlet Air System','IAS',50,':'),
    ('Hydro','Hydro Turbine-Generator','HTG',85,':'),
    ('Hydro','Governor','GOV',55,':'),
    ('Hydro','Cooling Water Pump','CWP',50,'A:A')
    AS t(fuel, class_name, abbr, crit, inst_csv)
),
inst AS (SELECT fuel, class_name, abbr, crit, explode(split(inst_csv, ',')) AS pair FROM tpl),
expanded AS (
  SELECT u.unit_id, u.unit_num, u.in_service_date, s.code, i.class_name, i.abbr, i.crit,
         split_part(i.pair, ':', 1) AS tag_sfx, split_part(i.pair, ':', 2) AS name_sfx
  FROM units u JOIN stations s ON u.station_id = s.station_id JOIN inst i ON i.fuel = u.unit_type
)
SELECT
  concat(code, unit_num, '-', abbr, tag_sfx) AS asset_id,
  unit_id,
  concat(code, unit_num, '-', abbr, tag_sfx) AS asset_tag,
  trim(concat(class_name, ' ', name_sfx)) AS asset_name,
  class_name AS asset_class,
  greatest(0, least(100, crit + (pmod(hash(concat(unit_id, abbr, tag_sfx)), 7) - 3))) AS criticality_score,
  element_at(
    CASE
      WHEN class_name LIKE '%Generator%'  THEN array('GE','Siemens')
      WHEN class_name LIKE '%Pump%'       THEN array('Flowserve','Sulzer')
      WHEN class_name LIKE '%Fan%'        THEN array('Howden','TLT')
      WHEN class_name LIKE '%Compressor%' THEN array('Atlas Copco','Dresser-Rand')
      WHEN class_name LIKE '%Mill%'       THEN array('Babcock & Wilcox','Riley')
      ELSE array('GE','ABB')
    END, pmod(abs(hash(concat(unit_id, abbr, tag_sfx))), 2) + 1) AS manufacturer,
  concat(upper(abbr), '-', cast(pmod(abs(hash(concat(unit_id, abbr, tag_sfx))), 900) + 100 AS string)) AS model,
  date_add(in_service_date, pmod(abs(hash(concat(unit_id, abbr, tag_sfx))), 3650)) AS install_date
FROM expanded
""")

# COMMAND ----------

# Sensors on the 7 instrumented assets. Thresholds put the hero below warn today (early catch).
spark.sql("""
CREATE OR REPLACE TEMP VIEW sensors AS
WITH live(asset_id, kind) AS (
  SELECT * FROM VALUES
    ('MRS4-IDFANE','motor'),('MRS4-BFPA','motor'),('HBR2-IDFANE','motor'),
    ('PNY2-CTG','turbine'),('CYP3-TG','turbine'),('HRN1-HTG','turbine'),('OAK1-CTG','turbine')
    AS t(asset_id, kind)
),
m(kind, measure_type, abbr, uom, warn, alarm) AS (
  SELECT * FROM VALUES
    ('motor','bearing_temp','BRGTEMP','degF',175D,185D),
    ('motor','vibration','VIB','in/s',0.30D,0.45D),
    ('motor','motor_current','MOTAMP','A',CAST(NULL AS DOUBLE),CAST(NULL AS DOUBLE)),
    ('motor','oil_temp','OILTEMP','degF',150D,160D),
    ('motor','load','LOAD','MW',CAST(NULL AS DOUBLE),CAST(NULL AS DOUBLE)),
    ('turbine','bearing_temp','BRGTEMP','degF',190D,205D),
    ('turbine','vibration','VIB','in/s',0.30D,0.45D),
    ('turbine','oil_temp','OILTEMP','degF',150D,165D),
    ('turbine','speed','SPEED','rpm',CAST(NULL AS DOUBLE),CAST(NULL AS DOUBLE)),
    ('turbine','load','LOAD','MW',CAST(NULL AS DOUBLE),CAST(NULL AS DOUBLE))
    AS t(kind, measure_type, abbr, uom, warn, alarm)
)
SELECT concat(l.asset_id, '-', m.abbr) AS sensor_id, l.asset_id,
       concat(l.asset_id, '-', m.abbr) AS tag_name, m.measure_type, m.uom AS unit_of_measure,
       'Plant Historian' AS historian_source, m.warn AS warn_threshold, m.alarm AS alarm_threshold
FROM live l JOIN m ON l.kind = m.kind
""")

# COMMAND ----------

# Work orders: ~3 years, PM heavy with a corrective/emergency tail, plus the hero trail
spark.sql("""
CREATE OR REPLACE TEMP VIEW work_orders AS
WITH base AS (
  SELECT a.asset_id, a.unit_id, a.asset_class,
         explode(sequence(1, cast(8 + a.criticality_score/8 + pmod(abs(hash(a.asset_id)),6) AS int))) AS seq
  FROM assets a
),
g AS (
  SELECT asset_id, unit_id, asset_class, seq,
    date_add(date_sub(current_date(), 1050), pmod(abs(hash(concat(asset_id,seq,'d'))),1015)) AS open_date,
    pmod(abs(hash(concat(asset_id,seq,'ty'))),100) AS rr,
    pmod(abs(hash(concat(asset_id,seq,'co'))),100000)/100000.0 AS u1,
    pmod(abs(hash(concat(asset_id,seq,'lh'))),100000)/100000.0 AS u2,
    element_at(array('BRG-WEAR','MISALIGN','SEAL-LEAK','VIB-HIGH','LUBE-FAIL','MOTOR-FAULT','EROSION','FOULING'),
               pmod(abs(hash(concat(asset_id,seq,'fc'))),8)+1) AS fc
  FROM base
),
t AS (SELECT *, CASE WHEN rr<68 THEN 'PM' WHEN rr<91 THEN 'Corrective' ELSE 'Emergency' END AS wo_type FROM g),
generated AS (
  SELECT
    concat('WO-', asset_id, '-', lpad(cast(seq AS string),3,'0')) AS wo_id,
    asset_id, unit_id, wo_type, open_date,
    CASE WHEN open_date > date_sub(current_date(),20) THEN NULL
         WHEN wo_type='PM'         THEN date_add(open_date, 1+pmod(abs(hash(concat(asset_id,seq,'cl'))),3))
         WHEN wo_type='Corrective' THEN date_add(open_date, 2+pmod(abs(hash(concat(asset_id,seq,'cl'))),9))
         ELSE date_add(open_date, 1+pmod(abs(hash(concat(asset_id,seq,'cl'))),5)) END AS close_date,
    round(CASE WHEN wo_type='PM' THEN 4+u2*12 WHEN wo_type='Corrective' THEN 16+u2*48 ELSE 40+u2*80 END,1) AS labor_hours,
    round(CASE WHEN wo_type='PM' THEN 2000+u1*6000 WHEN wo_type='Corrective' THEN 12000+u1*30000 ELSE 50000+u1*110000 END,0) AS cost,
    CASE WHEN wo_type='PM' THEN NULL ELSE fc END AS failure_code,
    concat(wo_type,' - ',CASE WHEN wo_type='PM' THEN 'routine service' ELSE fc END,' on ',asset_class) AS description
  FROM t
),
story(wo_id, asset_id, unit_id, wo_type, open_ago, close_ago, labor_hours, cost, failure_code, description) AS (
  SELECT * FROM VALUES
    ('WO-HERO-001','MRS4-IDFANE','MARSH-U4','Corrective',86,82,46D,28500D,'LUBE-FAIL','Corrective - lube system top-up and bearing inspection, ID Fan East'),
    ('WO-HERO-002','MRS4-IDFANE','MARSH-U4','PM',58,57,8D,4200D,CAST(NULL AS STRING),'PM - quarterly vibration survey, ID Fan East'),
    ('WO-HERO-003','MRS4-IDFANE','MARSH-U4','Corrective',22,18,52D,33800D,'BRG-WEAR','Corrective - bearing temperature trending high, lubrication service'),
    ('WO-HERO-004','MRS4-IDFANE','MARSH-U4','Emergency',7,CAST(NULL AS INT),0D,0D,'BRG-WEAR','Emergency - bearing temp rising, PdM alert, inspection open'),
    ('WO-MRS4BFP-R1','MRS4-BFPA','MARSH-U4','Corrective',40,36,40D,24000D,'SEAL-LEAK','Corrective - mechanical seal leak, boiler feed pump A'),
    ('WO-OAK1-R1','OAK1-CTG','OAKDALE-CT1','Emergency',45,43,60D,88000D,'VIB-HIGH','Emergency - high vibration trip, combustion turbine'),
    ('WO-OAK1-R2','OAK1-CTG','OAKDALE-CT1','Emergency',3,CAST(NULL AS INT),0D,0D,'VIB-HIGH','Emergency - vibration excursion on restart, inspection open')
    AS t(wo_id, asset_id, unit_id, wo_type, open_ago, close_ago, labor_hours, cost, failure_code, description)
)
SELECT * FROM generated
UNION ALL
SELECT wo_id, asset_id, unit_id, wo_type, date_sub(current_date(), open_ago),
       CASE WHEN close_ago IS NULL THEN NULL ELSE date_sub(current_date(), close_ago) END,
       labor_hours, cost, failure_code, description
FROM story
""")

# COMMAND ----------

# Outages: Marsh Creek and Oakdale biased toward more forced events; one hero derate
spark.sql("""
CREATE OR REPLACE TEMP VIEW outages AS
WITH base AS (
  SELECT u.unit_id, u.station_id, u.capacity_mw,
         explode(sequence(1, cast(5 + pmod(abs(hash(u.unit_id)),6) AS int))) AS seq
  FROM units u
),
g AS (
  SELECT unit_id, station_id, capacity_mw, seq,
    to_timestamp(date_add(date_sub(current_date(), 1050), pmod(abs(hash(concat(unit_id,seq,'d'))),1000)))
      + (pmod(abs(hash(concat(unit_id,seq,'h'))),24) * INTERVAL '1' HOUR) AS start_ts,
    pmod(abs(hash(concat(unit_id,seq,'f'))),100) AS fr,
    pmod(abs(hash(concat(unit_id,seq,'m'))),100000)/100000.0 AS um
  FROM base
),
t AS (SELECT *, CASE WHEN station_id IN ('MARSH','OAKDALE') THEN fr<72 ELSE fr<52 END AS forced FROM g)
SELECT
  concat('OUT-', unit_id, '-', lpad(cast(seq AS string),3,'0')) AS event_id,
  unit_id, CAST(NULL AS STRING) AS asset_id, start_ts,
  start_ts + (CASE WHEN forced THEN (2+pmod(abs(hash(concat(unit_id,seq,'dur'))),70))
                   ELSE (5+pmod(abs(hash(concat(unit_id,seq,'dur'))),15))*24 END * INTERVAL '1' HOUR) AS end_ts,
  forced,
  round(CASE WHEN forced THEN capacity_mw*(0.3+um*0.7) ELSE capacity_mw END,1) AS mw_lost,
  CASE WHEN forced THEN element_at(array('Boiler tube leak','ID fan bearing failure','Turbine trip','Pump seal failure','Condenser issue','Pulverizer fault'), pmod(abs(hash(concat(unit_id,seq,'c'))),6)+1)
       ELSE element_at(array('Scheduled major overhaul','Boiler inspection','Turbine inspection','SCR catalyst replacement'), pmod(abs(hash(concat(unit_id,seq,'c'))),4)+1) END AS cause
FROM t
UNION ALL
SELECT 'OUT-MRS4-H1','MARSH-U4','MRS4-IDFANE',
       to_timestamp(date_sub(current_date(), 62)) + INTERVAL 14 HOURS,
       to_timestamp(date_sub(current_date(), 62)) + INTERVAL 20 HOURS,
       true, 120D, 'ID fan bearing high temperature derate'
""")

# COMMAND ----------

# Planned maintenance schedule, including the upcoming Marsh Creek U4 major outage
spark.sql("""
CREATE OR REPLACE TEMP VIEW maint_schedule AS
WITH base AS (SELECT unit_id, explode(sequence(1, 2 + pmod(abs(hash(unit_id)),2))) AS seq FROM units),
g AS (
  SELECT unit_id, seq,
    date_add(date_sub(current_date(), 900), pmod(abs(hash(concat(unit_id,seq,'s'))),850)) AS start_date,
    pmod(abs(hash(concat(unit_id,seq,'t'))),3) AS tt
  FROM base
)
SELECT concat('SCH-',unit_id,'-',lpad(cast(seq AS string),2,'0')) AS schedule_id, unit_id, start_date,
  date_add(start_date, 7 + pmod(abs(hash(concat(unit_id,seq,'e'))),14)) AS end_date,
  element_at(array('Major','Minor','Inspection'), tt+1) AS outage_type,
  element_at(array('Major overhaul','Minor outage','Boiler and turbine inspection'), tt+1) AS scope
FROM g
UNION ALL
SELECT 'SCH-MRS4-NEXT','MARSH-U4', date_add(current_date(), 22), date_add(current_date(), 36),
       'Major','Major overhaul including ID fan bearing replacement'
""")

# COMMAND ----------

# Land each entity as a JSON export. Overwrite keeps reruns idempotent; Auto Loader picks up new files.
entities = {
    "stations": "SELECT station_id, station_name, fuel_type, region, nameplate_mw, commission_year FROM stations",
    "units": "SELECT * FROM units",
    "assets": "SELECT * FROM assets",
    "sensors": "SELECT * FROM sensors",
    "work_orders": "SELECT * FROM work_orders",
    "outages": "SELECT * FROM outages",
    "maint_schedule": "SELECT * FROM maint_schedule",
}
for name, q in entities.items():
    df = spark.sql(q)
    df.coalesce(1).write.mode("overwrite").json(f"{RAW}/{name}")
    print(f"{name:<15} {df.count():>6} rows -> {RAW}/{name}")

# COMMAND ----------

# Tables outside the pipeline: Zerobus landing table and the ML score table
spark.sql(f"""
CREATE TABLE IF NOT EXISTS {FQ}.pdm_raw_sensor_events (
  tag_name          STRING COMMENT 'Historian point / sensor tag',
  asset_id          STRING COMMENT 'Monitored asset',
  measure_type      STRING COMMENT 'bearing_temp, vibration, motor_current, oil_temp, load, speed',
  event_time_micros BIGINT COMMENT 'Reading timestamp as epoch microseconds',
  value             DOUBLE COMMENT 'Reading in the point engineering unit',
  quality           STRING COMMENT 'Historian quality flag: Good or Uncertain',
  source            STRING COMMENT 'Source historian'
)
COMMENT 'Raw streaming historian telemetry landed by Zerobus Ingest'
TBLPROPERTIES (delta.enableChangeDataFeed = true)
""")
spark.sql(f"""
CREATE TABLE IF NOT EXISTS {FQ}.pdm_ml_scores (
  asset_id STRING, failure_prob_30d DOUBLE, anomaly_score DOUBLE, predicted_ttf_days DOUBLE,
  model_version STRING, scored_at TIMESTAMP
)
COMMENT 'Latest ML scores per instrumented asset, written by the ML scoring task'
""")
display(spark.sql(f"SHOW TABLES IN {FQ}"))
