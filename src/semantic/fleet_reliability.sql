-- Governed fleet reliability KPIs (WEFOR, availability, NCF, reactive %), queried with MEASURE().
-- One definition shared by Genie, the AI/BI dashboard, and anyone writing SQL.
-- Runs as the last task of the refresh job, after the pipeline publishes gold.

CREATE OR REPLACE VIEW alyall.lowcountry_pdm.pdm_mv_fleet_reliability
WITH METRICS
LANGUAGE YAML
COMMENT 'Fleet reliability KPIs by station, unit, and month: WEFOR, NCF, availability, reactive percent'
AS $$
version: 0.1
source: alyall.lowcountry_pdm.pdm_gold_unit_reliability_monthly
dimensions:
  - name: Station
    expr: station_id
  - name: Unit
    expr: unit_id
  - name: Month
    expr: month
  - name: Year
    expr: year(month)
measures:
  - name: Forced Outage Events
    expr: SUM(forced_events)
  - name: Forced Outage Hours
    expr: SUM(forced_hours)
  - name: Planned Outage Hours
    expr: SUM(planned_hours)
  - name: MW Lost
    expr: SUM(mw_lost)
  - name: Availability Pct
    expr: 100 * (1 - SUM(forced_hours) / NULLIF(SUM(service_hours + forced_hours), 0))
  - name: WEFOR Pct
    expr: 100 * SUM(forced_hours) / NULLIF(SUM(service_hours + forced_hours), 0)
  - name: Net Capacity Factor Pct
    expr: 100 * SUM(generation_mwh) / NULLIF(SUM(capacity_mw * period_hours), 0)
  - name: Reactive Pct
    expr: 100 * SUM(reactive_wo) / NULLIF(SUM(wo_total), 0)
  - name: Work Orders
    expr: SUM(wo_total)
  - name: Repair Cost
    expr: SUM(repair_cost)
  - name: Avg Repair Cost
    expr: SUM(repair_cost) / NULLIF(SUM(reactive_wo), 0)
$$
