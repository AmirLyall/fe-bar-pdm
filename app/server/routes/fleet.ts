/** Fleet overview routes: headline KPIs, status-band counts, station cards, and the asset worklist. */
import type { Application } from 'express';
import { type PdmAppKit, fail } from './shared';

export function registerFleetRoutes(app: Application, appkit: PdmAppKit) {
  // Headline KPI cards
  app.get('/api/pdm/fleet-kpis', async (_req, res) => {
    try {
      const { rows } = await appkit.lakebase.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'Needs attention') AS assets_needing_attention,
          COALESCE(SUM(open_emergency), 0)                   AS open_emergency_work_orders,
          ROUND(AVG(health_score)::numeric, 1)               AS fleet_avg_health,
          COUNT(*) FILTER (WHERE has_sensor)                 AS assets_monitored
        FROM public.pdm_gold_asset_health
      `);
      res.json(rows[0] ?? {});
    } catch (err) {
      fail(res, 'get fleet KPIs', err);
    }
  });

  // Asset counts by status band (health of the fleet, not plant availability)
  app.get('/api/pdm/fleet-reliability', async (_req, res) => {
    try {
      const { rows } = await appkit.lakebase.query(`
        SELECT
          ROUND(AVG(health_score)::numeric, 1)                AS fleet_health,
          COUNT(*)                                            AS total_assets,
          COUNT(*) FILTER (WHERE status = 'Needs attention')  AS critical_assets,
          COUNT(*) FILTER (WHERE status = 'Warning')          AS warning_assets,
          COUNT(*) FILTER (WHERE status = 'Healthy')          AS healthy_assets,
          ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'Healthy') / COUNT(*), 1) AS pct_assets_healthy
        FROM public.pdm_gold_asset_health
      `);
      res.json(rows[0] ?? {});
    } catch (err) {
      fail(res, 'get fleet reliability', err);
    }
  });

  // One card per station, coloured by its worst asset
  app.get('/api/pdm/station-status', async (_req, res) => {
    try {
      const { rows } = await appkit.lakebase.query(`
        SELECT
          station_id,
          MAX(risk_score)                                AS max_risk_score,
          (array_agg(status ORDER BY risk_score DESC))[1] AS status,
          COUNT(*)                                       AS asset_count
        FROM public.pdm_gold_asset_health
        GROUP BY station_id
        ORDER BY max_risk_score DESC
      `);
      res.json(rows);
    } catch (err) {
      fail(res, 'get station status', err);
    }
  });

  // Asset worklist, highest risk first (the page filters and searches client-side)
  app.get('/api/pdm/top-assets', async (_req, res) => {
    try {
      const { rows } = await appkit.lakebase.query(`
        SELECT asset_id, asset_name, station_id, asset_class, has_sensor,
               bearing_temp_latest, bearing_temp_roc_per_day, vibration_latest,
               failure_prob_30d, risk_score, status
        FROM public.pdm_gold_asset_health
        ORDER BY risk_score DESC
      `);
      res.json(rows);
    } catch (err) {
      fail(res, 'get assets', err);
    }
  });
}
