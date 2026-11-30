/**
 * Row shapes for the asset detail screen. Each mirrors the server route that returns it in
 * server/routes/pdm-routes.ts.
 */

/** GET /api/pdm/asset/:assetId. One row of pdm_gold_asset_health. */
export interface AssetHealth {
  asset_id: string;
  asset_name: string;
  unit_id: string;
  station_id: string;
  asset_class: string;
  health_score: number;
  risk_score: number;
  criticality_score: number;
  status: string;
  failure_prob_30d: number;
  predicted_ttf_days: number;
  anomaly_score: number;
  bearing_temp_latest: number;
  bearing_temp_roc_per_day: number;
  vibration_latest: number;
  vibration_max_14d: number;
  motor_current_std_recent: number;
  oil_temp_latest: number;
  load_latest: number;
  updated_at: string;
  has_sensor?: boolean;
}

/** GET /api/pdm/telemetry/:assetId/:measureType. One historian sample. */
export interface TelemetryPoint {
  event_time_micros: number;
  value: number;
  quality: string;
  source: string;
}

/** GET /api/pdm/work-orders/:assetId. One CMMS history row for this asset. */
export interface WorkOrder {
  wo_id: string;
  asset_id: string;
  wo_type: string;
  open_date: string;
  close_date: string | null;
  labor_hours: number;
  cost: number;
  failure_code: string;
  description: string;
}

/** GET /api/pdm/ai-recommendation/:assetId. Only `recommendation` is generated text; the rest is computed. */
export interface AIRecommendation {
  asset_id: string;
  recommendation: string;
  urgency: string;
  failure_probability: string;
  bearing_temperature: string;
  temperature_rate_of_change: string;
  model: string;
  timestamp: string;
}
