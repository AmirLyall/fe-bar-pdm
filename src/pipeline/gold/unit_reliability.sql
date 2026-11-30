-- Gold unit reliability: one row per unit per month over the trailing ~3 years.
-- Backs the fleet reliability metric view (WEFOR, availability, NCF, reactive %).
-- generation_mwh is synthesized from service hours since there is no meter feed in this build.

CREATE OR REFRESH MATERIALIZED VIEW pdm_gold_unit_reliability_monthly
COMMENT 'Per unit per month reliability aggregates: forced/planned outage hours, generation, work orders'
AS
WITH months AS (
  SELECT explode(sequence(add_months(trunc(current_date(), 'MM'), -34), trunc(current_date(), 'MM'), INTERVAL 1 MONTH)) AS month
),
um AS (
  SELECT u.unit_id, u.station_id, u.capacity_mw, m.month FROM pdm_dim_unit u CROSS JOIN months m
),
oa AS (
  SELECT unit_id, CAST(date_trunc('MONTH', start_ts) AS DATE) AS month,
    sum(CASE WHEN forced THEN (unix_timestamp(end_ts) - unix_timestamp(start_ts)) / 3600.0 ELSE 0 END) AS forced_hours,
    sum(CASE WHEN NOT forced THEN (unix_timestamp(end_ts) - unix_timestamp(start_ts)) / 3600.0 ELSE 0 END) AS planned_hours,
    sum(CASE WHEN forced THEN 1 ELSE 0 END) AS forced_events,
    sum(mw_lost) AS mw_lost
  FROM pdm_fact_outage GROUP BY ALL
),
wa AS (
  SELECT unit_id, CAST(date_trunc('MONTH', open_date) AS DATE) AS month, count(*) AS wo_total,
    sum(CASE WHEN wo_type IN ('Corrective','Emergency') THEN 1 ELSE 0 END) AS reactive_wo,
    sum(cost) AS repair_cost
  FROM pdm_fact_work_order GROUP BY ALL
),
base AS (
  SELECT um.unit_id, um.station_id, um.month, um.capacity_mw,
    datediff(add_months(um.month, 1), um.month) * 24 AS period_hours,
    coalesce(oa.forced_hours, 0) AS forced_hours,
    coalesce(oa.planned_hours, 0) AS planned_hours,
    coalesce(oa.forced_events, 0) AS forced_events,
    coalesce(oa.mw_lost, 0) AS mw_lost,
    coalesce(wa.wo_total, 0) AS wo_total,
    coalesce(wa.reactive_wo, 0) AS reactive_wo,
    coalesce(wa.repair_cost, 0) AS repair_cost
  FROM um
  LEFT JOIN oa ON um.unit_id = oa.unit_id AND um.month = oa.month
  LEFT JOIN wa ON um.unit_id = wa.unit_id AND um.month = wa.month
)
SELECT unit_id, station_id, month, capacity_mw, period_hours,
  round(forced_hours, 1) AS forced_hours,
  round(planned_hours, 1) AS planned_hours,
  forced_events,
  round(mw_lost, 1) AS mw_lost,
  greatest(0, period_hours - forced_hours - planned_hours) AS service_hours,
  round(capacity_mw * greatest(0, period_hours - forced_hours - planned_hours)
        * (0.55 + pmod(abs(hash(concat(unit_id, month))), 100) / 100.0 * 0.30), 0) AS generation_mwh,
  wo_total, reactive_wo,
  round(repair_cost, 0) AS repair_cost
FROM base;
