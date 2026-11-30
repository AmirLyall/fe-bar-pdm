import { createApp, lakebase, genie, serving, server } from '@databricks/appkit';
import { setupSampleLakebaseRoutes } from './routes/lakebase/pdm-routes';

createApp({
  plugins: [
    lakebase(),
    genie({ spaces: { default: '01f1c6713f3f1947991871d7d4eab98e' } }),
    serving({ endpoints: { llm: { env: 'DATABRICKS_SERVING_ENDPOINT_NAME' } } }),
    server(),
  ],
  async onPluginsReady(appkit) {
    await setupSampleLakebaseRoutes(appkit);
  },
}).catch(console.error);
