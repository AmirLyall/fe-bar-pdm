/**
 * Types shared by more than one screen. Shapes mirror the rows returned by
 * server/routes/pdm-routes.ts; page-only types live next to their page.
 */

/** A row of pdm_app.work_order_requests. Used by the asset detail and work-order screens. */
export interface WorkOrderRequest {
  wo_req_id: number;
  asset_id: string;
  asset_name: string | null;
  station_id: string | null;
  priority: string;
  recommended_action: string | null;
  ai_recommendation: string | null;
  requested_by: string;
  status: string;
  reviewer: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
}
