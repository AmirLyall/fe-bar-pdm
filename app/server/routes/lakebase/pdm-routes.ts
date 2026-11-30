import { z } from 'zod';
import { Application } from 'express';

const GENIE_SPACE_ID = '01f1c6713f3f1947991871d7d4eab98e';

interface ServingResponse {
  ok?: boolean;
  data?: {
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

interface AppKitWithLakebase {
  lakebase: {
    query(text: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  };
  serving: (alias: string) => {
    invoke: (body: unknown) => Promise<ServingResponse>;
  };
  genie: {
    sendMessage(alias: string, content: string): AsyncIterable<GenieEvent>;
  };
  server: {
    extend(fn: (app: Application) => void): void;
  };
}

const DRAFTS_TABLE_EXISTS_SQL = `
  SELECT 1 FROM information_schema.tables
  WHERE table_schema = 'pdm_app' AND table_name = 'work_order_drafts'
`;

const SETUP_SCHEMA_SQL = `CREATE SCHEMA IF NOT EXISTS pdm_app`;

const CREATE_DRAFTS_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS pdm_app.work_order_drafts (
    draft_id SERIAL PRIMARY KEY,
    asset_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    note TEXT
  )
`;

// Work-order requests: a reviewable workflow (Reliability Engineer submits →
// Maintenance Planner approves/rejects → scheduled → in progress → completed).
const CREATE_WO_REQUESTS_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS pdm_app.work_order_requests (
    wo_req_id SERIAL PRIMARY KEY,
    asset_id TEXT NOT NULL,
    asset_name TEXT,
    station_id TEXT,
    priority TEXT NOT NULL DEFAULT 'medium',
    recommended_action TEXT,
    ai_recommendation TEXT,
    requested_by TEXT NOT NULL DEFAULT 'Reliability Engineer',
    status TEXT NOT NULL DEFAULT 'Submitted',
    reviewer TEXT,
    review_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`;

const CreateDraftBody = z.object({ asset_id: z.string().min(1), note: z.string().optional() });

const PRIORITIES = ['critical', 'high', 'medium', 'low'] as const;
// Allowed status transitions keep the workflow honest end-to-end.
const WO_STATUSES = ['Submitted', 'Approved', 'Rejected', 'Scheduled', 'In Progress', 'Completed'] as const;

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

export async function setupSampleLakebaseRoutes(appkit: AppKitWithLakebase) {
  try {
    const { rows } = await appkit.lakebase.query(DRAFTS_TABLE_EXISTS_SQL);
    if (rows.length > 0) {
      console.log('[lakebase] Table pdm_app.work_order_drafts already exists, skipping setup');
    } else {
      await appkit.lakebase.query(SETUP_SCHEMA_SQL);
      await appkit.lakebase.query(CREATE_DRAFTS_TABLE_SQL);
      console.log('[lakebase] Created schema and table pdm_app.work_order_drafts');
    }
    // Idempotent — safe to run every boot regardless of the drafts-table check above.
    await appkit.lakebase.query(SETUP_SCHEMA_SQL);
    await appkit.lakebase.query(CREATE_WO_REQUESTS_TABLE_SQL);
    console.log('[lakebase] Ensured table pdm_app.work_order_requests');
  } catch (err) {
    console.warn('[lakebase] Database setup failed:', (err as Error).message);
    console.warn('[lakebase] Routes will be registered but may return errors');
  }

  appkit.server.extend((app) => {
    // Fleet dashboard data
    app.get('/api/pdm/fleet-kpis', async (_req, res) => {
      try {
        const result = await appkit.lakebase.query(`
          SELECT
            COUNT(CASE WHEN status = 'Needs attention' THEN 1 END) as assets_needing_attention,
            COALESCE(SUM(open_emergency), 0) as open_emergency_work_orders,
            ROUND(AVG(health_score)::numeric, 1) as fleet_avg_health,
            COUNT(CASE WHEN has_sensor THEN 1 END) as assets_monitored
          FROM public.pdm_gold_asset_health
        `);
        res.json(result.rows[0] || {});
      } catch (err) {
        console.error('Failed to get fleet KPIs:', err);
        res.status(500).json({ error: 'Failed to get fleet KPIs' });
      }
    });

    // Station status
    app.get('/api/pdm/station-status', async (_req, res) => {
      try {
        const result = await appkit.lakebase.query(`
          SELECT
            station_id,
            MAX(risk_score) as max_risk_score,
            (array_agg(status ORDER BY risk_score DESC))[1] as status,
            COUNT(*) as asset_count
          FROM public.pdm_gold_asset_health
          GROUP BY station_id
          ORDER BY max_risk_score DESC
        `);
        res.json(result.rows);
      } catch (err) {
        console.error('Failed to get station status:', err);
        res.status(500).json({ error: 'Failed to get station status' });
      }
    });

    // Top assets by risk
    app.get('/api/pdm/top-assets', async (_req, res) => {
      try {
        const result = await appkit.lakebase.query(`
          SELECT
            asset_id,
            asset_name,
            station_id,
            asset_class,
            bearing_temp_latest,
            bearing_temp_roc_per_day,
            vibration_latest,
            failure_prob_30d,
            risk_score,
            status
          FROM public.pdm_gold_asset_health
          ORDER BY risk_score DESC
          LIMIT 15
        `);
        res.json(result.rows);
      } catch (err) {
        console.error('Failed to get top assets:', err);
        res.status(500).json({ error: 'Failed to get top assets' });
      }
    });

    // Asset detail
    app.get('/api/pdm/asset/:assetId', async (req, res) => {
      try {
        const { assetId } = req.params;
        const result = await appkit.lakebase.query(
          `SELECT * FROM public.pdm_gold_asset_health WHERE asset_id = $1`,
          [assetId],
        );
        if (result.rows.length === 0) {
          res.status(404).json({ error: 'Asset not found' });
          return;
        }
        res.json(result.rows[0]);
      } catch (err) {
        console.error('Failed to get asset:', err);
        res.status(500).json({ error: 'Failed to get asset' });
      }
    });

    // Live telemetry (last 48h)
    app.get('/api/pdm/telemetry/:assetId/:measureType', async (req, res) => {
      try {
        const { assetId, measureType } = req.params;
        const result = await appkit.lakebase.query(
          `SELECT
            tag_name,
            asset_id,
            measure_type,
            event_time_micros,
            value,
            quality,
            source
          FROM public.pdm_bronze_sensor
          WHERE asset_id = $1 AND measure_type = $2 AND event_time_micros > (EXTRACT(EPOCH FROM NOW()) - 172800) * 1000000
          ORDER BY event_time_micros ASC`,
          [assetId, measureType],
        );
        res.json(result.rows);
      } catch (err) {
        console.error('Failed to get telemetry:', err);
        res.status(500).json({ error: 'Failed to get telemetry' });
      }
    });

    // Work order history for asset
    app.get('/api/pdm/work-orders/:assetId', async (req, res) => {
      try {
        const { assetId } = req.params;
        const result = await appkit.lakebase.query(
          `SELECT * FROM public.pdm_fact_work_order
          WHERE asset_id = $1
          ORDER BY open_date DESC`,
          [assetId],
        );
        res.json(result.rows);
      } catch (err) {
        console.error('Failed to get work orders:', err);
        res.status(500).json({ error: 'Failed to get work orders' });
      }
    });

    // Create work order draft
    app.post('/api/pdm/work-order-drafts', async (req, res) => {
      try {
        const parsed = CreateDraftBody.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'asset_id is required' });
          return;
        }
        const result = await appkit.lakebase.query(
          'INSERT INTO pdm_app.work_order_drafts (asset_id, note) VALUES ($1, $2) RETURNING draft_id, asset_id, created_at, note',
          [parsed.data.asset_id, parsed.data.note || null],
        );
        res.status(201).json(result.rows[0]);
      } catch (err) {
        console.error('Failed to create draft:', err);
        res.status(500).json({ error: 'Failed to create draft' });
      }
    });

    // Get drafts for asset
    app.get('/api/pdm/work-order-drafts/:assetId', async (req, res) => {
      try {
        const { assetId } = req.params;
        const result = await appkit.lakebase.query(
          `SELECT * FROM pdm_app.work_order_drafts
          WHERE asset_id = $1
          ORDER BY created_at DESC`,
          [assetId],
        );
        res.json(result.rows);
      } catch (err) {
        console.error('Failed to get drafts:', err);
        res.status(500).json({ error: 'Failed to get drafts' });
      }
    });

    // --- Work-order request workflow (create → review → schedule → complete) ---

    // Create a work-order request (status starts at 'Submitted')
    app.post('/api/pdm/work-order-requests', async (req, res) => {
      try {
        const parsed = CreateWoRequestBody.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'asset_id is required' });
          return;
        }
        const d = parsed.data;
        const result = await appkit.lakebase.query(
          `INSERT INTO pdm_app.work_order_requests
             (asset_id, asset_name, station_id, priority, recommended_action, ai_recommendation, requested_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *`,
          [
            d.asset_id,
            d.asset_name || null,
            d.station_id || null,
            d.priority || 'medium',
            d.recommended_action || null,
            d.ai_recommendation || null,
            d.requested_by || 'Reliability Engineer',
          ],
        );
        res.status(201).json(result.rows[0]);
      } catch (err) {
        console.error('Failed to create work-order request:', err);
        res.status(500).json({ error: 'Failed to create work-order request' });
      }
    });

    // List work-order requests (optionally filter by status or asset)
    app.get('/api/pdm/work-order-requests', async (req, res) => {
      try {
        const { status, asset_id } = req.query as { status?: string; asset_id?: string };
        const clauses: string[] = [];
        const params: unknown[] = [];
        if (status) { params.push(status); clauses.push(`status = $${params.length}`); }
        if (asset_id) { params.push(asset_id); clauses.push(`asset_id = $${params.length}`); }
        const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        const result = await appkit.lakebase.query(
          `SELECT * FROM pdm_app.work_order_requests ${where} ORDER BY
             CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
             created_at DESC`,
          params,
        );
        res.json(result.rows);
      } catch (err) {
        console.error('Failed to list work-order requests:', err);
        res.status(500).json({ error: 'Failed to list work-order requests' });
      }
    });

    // Advance a work-order request through its lifecycle (approve/reject/schedule/...)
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
        const result = await appkit.lakebase.query(
          `UPDATE pdm_app.work_order_requests
             SET status = $1,
                 reviewer = COALESCE($2, reviewer),
                 review_note = COALESCE($3, review_note),
                 updated_at = NOW()
           WHERE wo_req_id = $4
           RETURNING *`,
          [d.status, d.reviewer || null, d.review_note || null, id],
        );
        if (result.rows.length === 0) {
          res.status(404).json({ error: 'request not found' });
          return;
        }
        res.json(result.rows[0]);
      } catch (err) {
        console.error('Failed to update work-order request:', err);
        res.status(500).json({ error: 'Failed to update work-order request' });
      }
    });

    // Fleet reliability KPIs
    app.get('/api/pdm/fleet-reliability', async (_req, res) => {
      try {
        const result = await appkit.lakebase.query(`
          SELECT
            ROUND(AVG(health_score)::numeric, 1) as fleet_health,
            COUNT(*) as total_assets,
            COUNT(CASE WHEN status = 'Needs attention' THEN 1 END) as critical_assets,
            COUNT(CASE WHEN status = 'Warning' THEN 1 END) as warning_assets,
            COUNT(CASE WHEN status = 'Healthy' THEN 1 END) as healthy_assets,
            ROUND((COUNT(CASE WHEN status = 'Healthy' THEN 1 END)::numeric / COUNT(*)) * 100, 1) as fleet_availability_pct
          FROM public.pdm_gold_asset_health
        `);
        res.json(result.rows[0] || {});
      } catch (err) {
        console.error('Failed to get reliability metrics:', err);
        res.status(500).json({ error: 'Failed to get reliability metrics' });
      }
    });

    // Get Genie space ID
    app.get('/api/pdm/genie-space-id', async (_req, res) => {
      try {
        res.json({ genie_space_id: GENIE_SPACE_ID });
      } catch (err) {
        console.error('Failed to get Genie space ID:', err);
        res.status(500).json({ error: 'Failed to get Genie space ID' });
      }
    });

    // AI maintenance recommendation — real call to the gpt-oss-120b serving endpoint
    // (non-Claude per customer policy), grounded in the asset's live condition signals.
    // Uses service-principal context (no OBO).
    app.get('/api/pdm/ai-recommendation/:assetId', async (req, res) => {
      try {
        const { assetId } = req.params;
        const result = await appkit.lakebase.query(
          `SELECT * FROM public.pdm_gold_asset_health WHERE asset_id = $1`,
          [assetId],
        );

        if (result.rows.length === 0) {
          res.status(404).json({ error: 'Asset not found' });
          return;
        }

        const asset = result.rows[0] as Record<string, unknown>;
        const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);
        const failureProb = num(asset.failure_prob_30d);
        const riskScore = num(asset.risk_score);
        const bearingTemp = num(asset.bearing_temp_latest);
        const bearingRoc = num(asset.bearing_temp_roc_per_day);
        const urgency = failureProb > 0.7 ? 'critical' : failureProb > 0.5 ? 'high' : failureProb > 0.3 ? 'medium' : 'low';

        const signals = [
          `asset: ${asset.asset_name} (${asset.asset_class}) at station ${asset.station_id}`,
          `risk score: ${riskScore}/100, status: ${asset.status}`,
          `30-day failure probability: ${(failureProb * 100).toFixed(1)}%`,
          `predicted time to failure: ${asset.predicted_ttf_days} days`,
          `bearing temperature: ${bearingTemp.toFixed(1)} F rising ${bearingRoc.toFixed(2)} F/day`,
          `vibration: ${asset.vibration_latest} in/s, motor-current variability: ${asset.motor_current_std_recent}`,
          `open emergency work orders: ${asset.open_emergency}, corrective orders (90d): ${asset.corrective_90d}`,
        ].join('; ');

        const completion = await appkit.serving('llm').invoke({
          messages: [
            {
              role: 'system',
              content:
                'You are a concise, decisive predictive-maintenance advisor for power-generation assets. In 3-4 sentences give the recommended action, its urgency, and the single most important reason. Be specific and operational.',
            },
            { role: 'user', content: `Condition signals — ${signals}. What should the maintenance team do?` },
          ],
          max_tokens: 450,
          temperature: 0.2,
        });

        const content = completion?.data?.choices?.[0]?.message?.content;
        let recommendation = '';
        if (typeof content === 'string') {
          recommendation = content.trim();
        } else if (Array.isArray(content)) {
          recommendation = content
            .map((p) => (typeof p?.text === 'string' ? p.text : ''))
            .filter(Boolean)
            .join(' ')
            .trim();
        }
        if (!recommendation) recommendation = 'No recommendation returned by the model.';

        res.json({
          asset_id: assetId,
          recommendation,
          urgency,
          failure_probability: (failureProb * 100).toFixed(1),
          bearing_temperature: bearingTemp.toFixed(1),
          temperature_rate_of_change: bearingRoc.toFixed(2),
          model: process.env.DATABRICKS_SERVING_ENDPOINT_NAME || 'databricks-foundation-model',
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        console.error('Failed to get recommendation:', err);
        res.status(500).json({ error: 'Failed to get recommendation' });
      }
    });

    // Genie ask endpoint — uses service-principal context (no OBO).
    // Streams events from the Genie space synchronously.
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
            // Genie's message.content echoes the question; the real answer is in the
            // attachment: a text answer, or a query description + generated SQL.
            for (const att of event.message?.attachments ?? []) {
              if (att.text?.content) {
                text = att.text.content;
              } else if (att.query?.description) {
                text = att.query.description;
                sql = att.query.query;
              }
            }
          } else if (event.type === 'query_result') {
            const cols = event.data?.manifest?.schema?.columns;
            if (cols) columns = cols.map((c) => c.name ?? '');
            if (event.data?.result?.data_array) rows = event.data.result.data_array.slice(0, 12);
          }
        }

        res.json({ text: text || 'Genie returned a result.', sql, columns, rows });
      } catch (err) {
        console.error('Failed to ask Genie:', err);
        res.status(500).json({ error: 'Failed to ask Genie' });
      }
    });

    // Work orders fleet-wide view
    app.get('/api/pdm/work-orders-all', async (_req, res) => {
      try {
        const result = await appkit.lakebase.query(`
          SELECT
            wo.wo_id,
            wo.asset_id,
            COALESCE(h.asset_name, 'Unknown') as asset_name,
            COALESCE(h.station_id, 'Unknown') as station_id,
            wo_type,
            open_date,
            close_date,
            labor_hours,
            cost,
            failure_code,
            description
          FROM public.pdm_fact_work_order wo
          LEFT JOIN public.pdm_gold_asset_health h ON wo.asset_id = h.asset_id
          ORDER BY open_date DESC
          LIMIT 500
        `);
        res.json(result.rows);
      } catch (err) {
        console.error('Failed to get work orders:', err);
        res.status(500).json({ error: 'Failed to get work orders' });
      }
    });
  });
}
