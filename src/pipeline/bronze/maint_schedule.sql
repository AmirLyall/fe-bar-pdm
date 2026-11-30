-- Bronze: raw maint_schedule export from the EAM/CMMS landing volume, appended as-is by Auto Loader.
CREATE OR REFRESH STREAMING TABLE pdm_bronze_maint_schedule
COMMENT 'Raw maint_schedule export ingested by Auto Loader, with file lineage'
AS SELECT
  *,
  _metadata.file_path AS _source_file,
  _metadata.file_modification_time AS _file_ts
FROM STREAM read_files('${raw_path}/maint_schedule', format => 'json', inferColumnTypes => true);
