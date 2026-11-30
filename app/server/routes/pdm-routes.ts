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
import { z } from 'zod';
import type { Application, Response } from 'express';

// ---------------------------------------------------------------------------
// Types for the AppKit plugins this module uses
// ---------------------------------------------------------------------------

interface ServingResponse {
  ok?: boolean;
  data?: {
    // `content` is a string for instruct models; reasoning models return an array of parts
    choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
  };
}

interface GenieAttachment {
  text?: { content?: string };
  query?: { description?: string; query?: string };
}

interface GenieEvent {
  type?: string;
  message?: { content?: string; attachments?: GenieAttachment[] };
  data?: { manifest?: { schema?: { columns?: Array<{ name?: string }> } }; result?: { data_array?: unknown[][] } };
  [key: string]: unknown;
}

export interface PdmAppKit {
  lakebase: { query(text: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };
  serving: (alias: string) => { invoke: (body: unknown) => Promise<ServingResponse> };
  genie: { sendMessage(alias: string, content: string): AsyncIterable<GenieEvent> };
  server: { extend(fn: (app: Application) => void): void };
}

// ---------------------------------------------------------------------------
// App-owned table: work-order requests
// ---------------------------------------------------------------------------

// Lifecycle: a Reliability Engineer submits a request, a Maintenance Planner approves or rejects
// it, then it moves to Scheduled -> In Progress -> Completed. Created on boot so a fresh Lakebase
// branch needs no manual setup; because the app's service principal runs this, it owns the table.
const SETUP_SQL = [
  `CREATE SCHEMA IF NOT EXISTS pdm_app`,
  `CREATE TABLE IF NOT EXISTS pdm_app.work_order_requests (
     wo_req_id          SERIAL PRIMARY KEY,
     asset_id           TEXT NOT NULL,
     asset_name         TEXT,
     station_id         TEXT,
     priority           TEXT NOT NULL DEFAULT 'medium',
     recommended_action TEXT,
     ai_recommendation  TEXT,
     requested_by       TEXT NOT NULL DEFAULT 'Reliability Engineer',
     status             TEXT NOT NULL DEFAULT 'Submitted',
     reviewer           TEXT,
     review_note        TEXT,
     created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,
];

const PRIORITIES = ['critical', 'high', 'medium', 'low'] as const;
const WO_STATUSES = ['Submitted', 'Approved', 'Rejected', 'Scheduled', 'In Progress', 'Completed'] as const;

// Request bodies are validated with zod so bad input becomes a 400, never a SQL error
const CreateWoRequestBody = z.object({
  asset_id: z.string().min(1),
  asset_name: z.string().optional(),
  station_id: z.string().optional(),
  priority: z.enum(PRIORITIES).optional(),
  recommended_action: z.string().optional(),
  ai_recommendation: z.string().optional(),
  requested_by: z.string().optional(),
});

const UpdateWoRequestBody = z.object({
  status: z.enum(WO_STATUSES),
  reviewer: z.string().optional(),
  review_note: z.string().optional(),
});

// How much telemetry history the live chart shows
const TELEMETRY_WINDOW_HOURS = 48;

/** Log the real error server-side, return a generic message to the browser. */
function fail(res: Response, what: string, err: unknown) {
  console.error(`Failed to ${what}:`, err);
  res.status(500).json({ error: `Failed to ${what}` });
}

/** Map the ML failure probability to the priority used for work orders. */
function urgencyFor(failureProb: number): (typeof PRIORITIES)[number] {
  if (failureProb > 0.7) return 'critical';
  if (failureProb > 0.5) return 'high';
  if (failureProb > 0.3) return 'medium';
  return 'low';
}

export async function setupPdmRoutes(appkit: PdmAppKit) {
  try {
    for (const sql of SETUP_SQL) await appkit.lakebase.query(sql);
    console.log('[lakebase] Ensured pdm_app.work_order_requests');
  } catch (err) {
    // Keep serving read routes even if the write table could not be created
    console.warn('[lakebase] Setup failed, work-order requests will error:', (err as Error).message);
  }

  appkit.server.extend((app) => {
    // -----------------------------------------------------------------------
    // Fleet overview
    // -----------------------------------------------------------------------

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

    // -----------------------------------------------------------------------
    // Asset detail
    // -----------------------------------------------------------------------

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

    // -----------------------------------------------------------------------
    // AI recommendation
    // -----------------------------------------------------------------------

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

    // -----------------------------------------------------------------------
    // Genie
    // -----------------------------------------------------------------------

    // Ask the Genie space a question and return the answer text, generated SQL, and up to 12 rows.
    app.post('/api/pdm/genie-ask', async (req, res) => {
      try {
        const { question } = req.body as { question?: string };
        if (!question || typeof question !== 'string') {
          res.status(400).json({ error: 'question is required' });
          return;
        }

        let text = '';
        let sql: string | undefined;
        let columns: string[] | undefined;
        let rows: unknown[][] | undefined;

        for await (const event of appkit.genie.sendMessage('default', question)) {
          if (event.type === 'message_result') {
            // message.content echoes the question; the answer is in the attachments,
            // either a text reply or a query (description + generated SQL)
            for (const att of event.message?.attachments ?? []) {
              if (att.text?.content) {
                text = att.text.content;
              } else if (att.query?.description) {
                text = att.query.description;
                sql = att.query.query;
              }
            }
          } else if (event.type === 'query_result') {
            // Result rows arrive in a separate event
            const cols = event.data?.manifest?.schema?.columns;
            if (cols) columns = cols.map((c) => c.name ?? '');
            if (event.data?.result?.data_array) rows = event.data.result.data_array.slice(0, 12);
          }
        }

        res.json({ text: text || 'Genie returned a result.', sql, columns, rows });
      } catch (err) {
        fail(res, 'ask Genie', err);
      }
    });

    // -----------------------------------------------------------------------
    // Work-order request workflow (app-owned writes)
    // -----------------------------------------------------------------------

    // Submit a request; status starts at 'Submitted'
    app.post('/api/pdm/work-order-requests', async (req, res) => {
      try {
        const parsed = CreateWoRequestBody.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'asset_id is required' });
          return;
        }
        const d = parsed.data;
        const { rows } = await appkit.lakebase.query(
          `INSERT INTO pdm_app.work_order_requests
             (asset_id, asset_name, station_id, priority, recommended_action, ai_recommendation, requested_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *`,
          [
            d.asset_id,
            d.asset_name ?? null,
            d.station_id ?? null,
            d.priority ?? 'medium',
            d.recommended_action ?? null,
            d.ai_recommendation ?? null,
            d.requested_by ?? 'Reliability Engineer',
          ],
        );
        res.status(201).json(rows[0]);
      } catch (err) {
        fail(res, 'create work-order request', err);
      }
    });

    // List requests, optionally filtered by status or asset; most urgent first
    app.get('/api/pdm/work-order-requests', async (req, res) => {
      try {
        const { status, asset_id } = req.query as { status?: string; asset_id?: string };
        // Build the WHERE clause from parameters only, never by interpolating user input
        const clauses: string[] = [];
        const params: unknown[] = [];
        if (status) { params.push(status); clauses.push(`status = $${params.length}`); }
        if (asset_id) { params.push(asset_id); clauses.push(`asset_id = $${params.length}`); }
        const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        const { rows } = await appkit.lakebase.query(
          `SELECT * FROM pdm_app.work_order_requests ${where}
           ORDER BY CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
                    created_at DESC`,
          params,
        );
        res.json(rows);
      } catch (err) {
        fail(res, 'list work-order requests', err);
      }
    });

    // Move a request to its next status (approve, reject, schedule, start, complete)
    app.patch('/api/pdm/work-order-requests/:id', async (req, res) => {
      try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) {
          res.status(400).json({ error: 'invalid id' });
          return;
        }
        const parsed = UpdateWoRequestBody.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'valid status is required' });
          return;
        }
        const d = parsed.data;
        const { rows } = await appkit.lakebase.query(
          `UPDATE pdm_app.work_order_requests
             SET status = $1,
                 reviewer = COALESCE($2, reviewer),
                 review_note = COALESCE($3, review_note),
                 updated_at = NOW()
           WHERE wo_req_id = $4
           RETURNING *`,
          [d.status, d.reviewer ?? null, d.review_note ?? null, id],
        );
        if (rows.length === 0) {
          res.status(404).json({ error: 'request not found' });
          return;
        }
        res.json(rows[0]);
      } catch (err) {
        fail(res, 'update work-order request', err);
      }
    });
  });
}
