/**
 * PdM Ops Console server: AppKit wires up Lakebase, Genie, and Model Serving, then
 * registers the app's API routes. Resource IDs come from app.yaml, not code.
 */
import { createApp, lakebase, genie, serving, server } from '@databricks/appkit';
import { setupPdmRoutes } from './routes/pdm-routes';

const genieSpaceId = process.env.DATABRICKS_GENIE_SPACE_ID;
if (!genieSpaceId) throw new Error('DATABRICKS_GENIE_SPACE_ID is not set');

createApp({
  plugins: [
    lakebase(), // Postgres pool for the Lakebase endpoint in LAKEBASE_ENDPOINT
    genie({ spaces: { default: genieSpaceId } }),
    serving({ endpoints: { llm: { env: 'DATABRICKS_SERVING_ENDPOINT_NAME' } } }),
    server(),
  ],
  async onPluginsReady(appkit) {
    await setupPdmRoutes(appkit);
  },
}).catch(console.error);
