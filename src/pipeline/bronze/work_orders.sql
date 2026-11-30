-- Bronze: raw work_orders export from the EAM/CMMS landing volume, appended as-is by Auto Loader.
CREATE OR REFRESH STREAMING TABLE pdm_bronze_work_orders
COMMENT 'Raw work_orders export ingested by Auto Loader, with file lineage'
AS SELECT
  *,
  _metadata.file_path AS _source_file,
  _metadata.file_modification_time AS _file_ts
FROM STREAM read_files('${raw_path}/work_orders', format => 'json', inferColumnTypes => true);
