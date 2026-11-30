/** AI recommendation route: an LLM writes the narrative, the ML model sets the urgency. */
import type { Application } from 'express';
import { type PdmAppKit, fail, urgencyFor } from './shared';

export function registerAiRoutes(app: Application, appkit: PdmAppKit) {
  // Grounds the LLM in the asset's actual signals (ML scores, sensor trends, open work) and asks
  // for a short, operational recommendation. Urgency comes from the ML model, not the LLM, so the
  // priority is deterministic and explainable; the LLM only writes the narrative.
  app.get('/api/pdm/ai-recommendation/:assetId', async (req, res) => {
    try {
      const { assetId } = req.params;
      const { rows } = await appkit.lakebase.query(
        `SELECT * FROM public.pdm_gold_asset_health WHERE asset_id = $1`,
        [assetId],
      );
      if (rows.length === 0) {
        res.status(404).json({ error: 'Asset not found' });
        return;
      }

      const asset = rows[0];
      const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);
      const failureProb = num(asset.failure_prob_30d);
      const bearingTemp = num(asset.bearing_temp_latest);
      const bearingRoc = num(asset.bearing_temp_roc_per_day);

      // Lakebase returns NULL for assets without sensors; show those as "n/a", not "null"
      const txt = (v: unknown) => (v === null || v === undefined ? 'n/a' : String(v as string | number));
      const signals = [
        `asset: ${txt(asset.asset_name)} (${txt(asset.asset_class)}) at station ${txt(asset.station_id)}`,
        `risk score: ${num(asset.risk_score)}/100, status: ${txt(asset.status)}`,
        `30-day failure probability: ${(failureProb * 100).toFixed(1)}%`,
        `predicted days until bearing alarm: ${txt(asset.predicted_ttf_days)}`,
        `bearing temperature: ${bearingTemp.toFixed(1)} F rising ${bearingRoc.toFixed(2)} F/day`,
        `vibration: ${txt(asset.vibration_latest)} in/s, motor-current variability: ${txt(asset.motor_current_std_recent)}`,
        `open emergency work orders: ${txt(asset.open_emergency)}, corrective orders (90d): ${txt(asset.corrective_90d)}`,
      ].join('; ');

      const completion = await appkit.serving('llm').invoke({
        messages: [
          {
            role: 'system',
            content:
              'You are a concise, decisive predictive-maintenance advisor for power-generation assets. ' +
              'In 3-4 sentences give the recommended action, its urgency, and the single most important reason. ' +
              'Be specific and operational.',
          },
          { role: 'user', content: `Condition signals: ${signals}. What should the maintenance team do?` },
        ],
        max_tokens: 450,
        temperature: 0.2, // low temperature keeps the advice stable between page loads
      });

      // AppKit wraps the endpoint response as { ok, data }; handle string or multi-part content
      const content = completion?.data?.choices?.[0]?.message?.content;
      const recommendation =
        (typeof content === 'string'
          ? content
          : (content ?? []).map((p) => p?.text ?? '').filter(Boolean).join(' ')
        ).trim() || 'No recommendation returned by the model.';

      res.json({
        asset_id: assetId,
        recommendation,
        urgency: urgencyFor(failureProb),
        failure_probability: (failureProb * 100).toFixed(1),
        bearing_temperature: bearingTemp.toFixed(1),
        temperature_rate_of_change: bearingRoc.toFixed(2),
        model: process.env.DATABRICKS_SERVING_ENDPOINT_NAME,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      fail(res, 'get recommendation', err);
    }
  });
}
