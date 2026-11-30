/**
 * Worklist table. Rows are already filtered and sorted by the page; this component only renders
 * them, plus the loading and empty states. Clicking a row opens the asset detail page.
 *
 * Bearing temperature, Fail 30d, and Risk headers are sortable. Clicking the active header
 * flips the direction; clicking another header sorts it descending first.
 */
import { useNavigate } from 'react-router';
import { Skeleton, Badge } from '@databricks/appkit-ui/react';
import { Wifi } from 'lucide-react';
import { getStatusVariant, getStatusIcon } from '../../../lib/status';
import { isSensored, type Asset, type AssetSortKey } from '../model';

interface AssetTableProps {
  assets: Asset[];
  loading: boolean;
  sortBy: AssetSortKey;
  sortDesc: boolean;
  onSort: (col: AssetSortKey) => void;
}

export function AssetTable({ assets, loading, sortBy, sortDesc, onSort }: AssetTableProps) {
  const navigate = useNavigate();
  const arrow = (col: AssetSortKey) => (sortBy === col ? (sortDesc ? '↓' : '↑') : '');

  if (loading) {
    // Placeholder rows have no identity, so positional keys are fine here.
    return (
      <div className="space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          // eslint-disable-next-line react/no-array-index-key
          <Skeleton key={i} className="h-12" />
        ))}
      </div>
    );
  }

  if (assets.length === 0) {
    return <p className="text-muted-foreground text-sm text-center py-8">No assets match the filters.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-muted-foreground text-xs font-semibold">
            <th className="pb-3 text-left">Asset</th>
            <th className="pb-3 text-left">Station</th>
            <th className="pb-3 text-left">Class</th>
            <th className="pb-3 text-center">Sensors</th>
            <th className="pb-3 text-right cursor-pointer hover:text-foreground" onClick={() => onSort('temp')}>
              Bearing Temp {arrow('temp')}
            </th>
            <th className="pb-3 text-right">Temp ROC</th>
            <th className="pb-3 text-right">Vibration</th>
            <th className="pb-3 text-right cursor-pointer hover:text-foreground" onClick={() => onSort('fail')}>
              Fail 30d {arrow('fail')}
            </th>
            <th className="pb-3 text-right cursor-pointer hover:text-foreground" onClick={() => onSort('risk')}>
              Risk {arrow('risk')}
            </th>
            <th className="pb-3 text-center">Status</th>
          </tr>
        </thead>
        <tbody>
          {assets.map((asset) => (
            <tr
              key={asset.asset_id}
              onClick={() => void navigate(`/asset/${asset.asset_id}`)}
              className="border-b hover:bg-muted/50 transition-colors cursor-pointer"
              title="Open asset detail"
            >
              <td className="py-3 font-medium text-foreground">{asset.asset_name}</td>
              <td className="py-3 text-muted-foreground">{asset.station_id}</td>
              <td className="py-3 text-muted-foreground">{asset.asset_class}</td>
              <td className="py-3 text-center">
                {isSensored(asset) ? (
                  <span
                    className="inline-flex items-center gap-1 text-xs font-medium"
                    style={{ color: 'var(--brand-green)' }}
                  >
                    <Wifi className="w-3 h-3" /> Live
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </td>
              <td className="py-3 text-right">
                {asset.bearing_temp_latest != null ? `${asset.bearing_temp_latest.toFixed(1)}°F` : 'N/A'}
              </td>
              <td className="py-3 text-right">
                {asset.bearing_temp_roc_per_day != null ? asset.bearing_temp_roc_per_day.toFixed(2) : 'N/A'}
              </td>
              <td className="py-3 text-right">
                {asset.vibration_latest != null ? asset.vibration_latest.toFixed(2) : 'N/A'}
              </td>
              <td className="py-3 text-right">{asset.failure_prob_30d != null ? `${(asset.failure_prob_30d * 100).toFixed(1)}%` : 'N/A'}</td>
              <td className="py-3 text-right font-semibold">{asset.risk_score}</td>
              <td className="py-3 text-center">
                <Badge variant={getStatusVariant(asset.status)} className="gap-1">
                  {getStatusIcon(asset.status)}
                  {asset.status}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
