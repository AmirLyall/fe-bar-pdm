/** Row shapes for the fleet overview, matching the /api/pdm/fleet-* and station-status routes. */

/** Headline counts from /api/pdm/fleet-kpis. */
export interface KPIData {
  assets_needing_attention: number;
  open_emergency_work_orders: number;
  fleet_avg_health: number;
  assets_monitored: number;
}

/** Status-band counts from /api/pdm/fleet-reliability. */
export interface ReliabilityData {
  fleet_health: number;
  total_assets: number;
  critical_assets: number;
  warning_assets: number;
  healthy_assets: number;
  pct_assets_healthy: number;
}

/** One card per station from /api/pdm/station-status, worst station first. */
export interface StationStatus {
  station_id: string;
  max_risk_score: number;
  status: string;
  asset_count: number;
}
