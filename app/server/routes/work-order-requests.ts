/** Work-order request workflow: the one place the app writes, to its own pdm_app schema. */
import type { Application } from 'express';
import { z } from 'zod';
import { PRIORITIES, type PdmAppKit, fail } from './shared';

// Lifecycle: a Reliability Engineer submits a request, a Maintenance Planner approves or rejects
// it, then it moves to Scheduled -> In Progress -> Completed. Created on boot so a fresh Lakebase
// branch needs no manual setup; because the app's service principal runs this, it owns the table.
export const SETUP_SQL = [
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

export function registerWorkOrderRequestRoutes(app: Application, appkit: PdmAppKit) {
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
}
