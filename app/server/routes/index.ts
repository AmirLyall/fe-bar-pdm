/**
 * API routes for the PdM Ops Console.
 *
 * Data sources:
 *   - Lakebase (Postgres) `public.*`  synced read-only copies of governed Unity Catalog tables:
 *       pdm_gold_asset_health   one row per asset (risk, health, ML predictions)  [snapshot sync]
 *       pdm_fact_work_order     CMMS work-order history                            [snapshot sync]
 *       pdm_raw_sensor_events   historian telemetry landed by Zerobus              [continuous sync]
 *   - Lakebase `pdm_app.*`  tables the app owns and writes (the work-order request workflow)
 *   - Model Serving  an LLM that turns an asset's condition signals into a recommendation
 *   - Genie          natural-language questions over the same governed tables
 *
 * Every route runs as the app's service principal, so access is governed by grants on that
 * principal rather than by each user's token.
 */
import { type PdmAppKit } from './shared';
import { registerFleetRoutes } from './fleet';
import { registerAssetRoutes } from './assets';
import { registerAiRoutes } from './ai';
import { registerGenieRoutes } from './genie';
import { registerWorkOrderRequestRoutes, SETUP_SQL } from './work-order-requests';

export type { PdmAppKit };

export async function setupPdmRoutes(appkit: PdmAppKit) {
  try {
    for (const sql of SETUP_SQL) await appkit.lakebase.query(sql);
    console.log('[lakebase] Ensured pdm_app.work_order_requests');
  } catch (err) {
    // Keep serving read routes even if the write table could not be created
    console.warn('[lakebase] Setup failed, work-order requests will error:', (err as Error).message);
  }

  appkit.server.extend((app) => {
    registerFleetRoutes(app, appkit);
    registerAssetRoutes(app, appkit);
    registerAiRoutes(app, appkit);
    registerGenieRoutes(app, appkit);
    registerWorkOrderRequestRoutes(app, appkit);
  });
}
