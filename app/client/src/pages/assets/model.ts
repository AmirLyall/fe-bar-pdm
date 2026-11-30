/** Row shape and helpers for the asset worklist. Shape mirrors GET /api/pdm/top-assets. */

export interface Asset {
  asset_id: string;
  asset_name: string;
  station_id: string;
  asset_class: string;
  bearing_temp_latest: number;
  bearing_temp_roc_per_day: number;
  vibration_latest: number;
  failure_prob_30d: number;
  risk_score: number;
  status: string;
  has_sensor?: boolean;
}

/** Columns the worklist can be sorted by. Status and station are not sortable. */
export type AssetSortKey = 'risk' | 'temp' | 'fail';

/**
 * True when the asset has live sensors. The server flag is the primary signal; a non-null bearing
 * temperature also counts, so an asset with readings still shows as sensored if the flag lags.
 */
export function isSensored(asset: Asset): boolean {
  return Boolean(asset.has_sensor) || asset.bearing_temp_latest != null;
}
