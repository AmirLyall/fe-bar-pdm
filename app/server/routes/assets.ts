/** Asset detail routes: one asset, its live telemetry, and work-order history. */
import type { Application } from 'express';
import { type PdmAppKit, fail } from './shared';

// How much telemetry history the live chart shows
const TELEMETRY_WINDOW_HOURS = 48;

export function registerAssetRoutes(app: Application, appkit: PdmAppKit) {
  app.get('/api/pdm/asset/:assetId', async (req, res) => {
    try {
      const { rows } = await appkit.lakebase.query(
        `SELECT * FROM public.pdm_gold_asset_health WHERE asset_id = $1`,
        [req.params.assetId],
      );
      if (rows.length === 0) {
        res.status(404).json({ error: 'Asset not found' });
        return;
      }
      res.json(rows[0]);
    } catch (err) {
      fail(res, 'get asset', err);
    }
  });

  // Live telemetry for one measure on one asset. The continuous sync keeps this table seconds
  // behind Zerobus, so the chart polls this route rather than the warehouse.
  app.get('/api/pdm/telemetry/:assetId/:measureType', async (req, res) => {
    try {
      const { rows } = await appkit.lakebase.query(
        `SELECT tag_name, asset_id, measure_type, event_time_micros, value, quality, source
         FROM public.pdm_raw_sensor_events
         WHERE asset_id = $1
           AND measure_type = $2
           AND event_time_micros > (EXTRACT(EPOCH FROM NOW()) - $3 * 3600) * 1000000
         ORDER BY event_time_micros`,
        [req.params.assetId, req.params.measureType, TELEMETRY_WINDOW_HOURS],
      );
      res.json(rows);
    } catch (err) {
      fail(res, 'get telemetry', err);
    }
  });

  // Work-order history for one asset
  app.get('/api/pdm/work-orders/:assetId', async (req, res) => {
    try {
      const { rows } = await appkit.lakebase.query(
        `SELECT * FROM public.pdm_fact_work_order WHERE asset_id = $1 ORDER BY open_date DESC`,
        [req.params.assetId],
      );
      res.json(rows);
    } catch (err) {
      fail(res, 'get work orders', err);
    }
  });

  // Fleet-wide work-order log (most recent 500)
  app.get('/api/pdm/work-orders-all', async (_req, res) => {
    try {
      const { rows } = await appkit.lakebase.query(`
        SELECT wo.wo_id, wo.asset_id,
               COALESCE(h.asset_name, 'Unknown') AS asset_name,
               COALESCE(h.station_id, 'Unknown') AS station_id,
               wo.wo_type, wo.open_date, wo.close_date, wo.labor_hours, wo.cost,
               wo.failure_code, wo.description
        FROM public.pdm_fact_work_order wo
        LEFT JOIN public.pdm_gold_asset_health h ON wo.asset_id = h.asset_id
        ORDER BY wo.open_date DESC
        LIMIT 500
      `);
      res.json(rows);
    } catch (err) {
      fail(res, 'get work orders', err);
    }
  });
}
