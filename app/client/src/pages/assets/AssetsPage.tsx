import { useEffect, useState } from 'react';
import { Card, CardContent, Skeleton, Badge, Alert } from '@databricks/appkit-ui/react';
import { AlertTriangle, AlertCircle, CheckCircle, Wifi } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';

interface Asset {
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

const getStatusVariant = (status: string): 'default' | 'destructive' | 'secondary' | 'outline' => {
  switch (status) {
    case 'Needs attention': return 'destructive';
    case 'Warning': return 'secondary';
    case 'Monitor': return 'outline';
    case 'Healthy': return 'default';
    default: return 'outline';
  }
};

const getStatusIcon = (status: string) => {
  switch (status) {
    case 'Needs attention': return <AlertTriangle className="w-3 h-3" />;
    case 'Warning': return <AlertCircle className="w-3 h-3" />;
    default: return <CheckCircle className="w-3 h-3" />;
  }
};

export function AssetsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [assetStation, setAssetStation] = useState(searchParams.get('station') || '');
  const [assetStatus, setAssetStatus] = useState('');
  const [sensorsOnly, setSensorsOnly] = useState(false);
  const [assetSearch, setAssetSearch] = useState('');
  const [assetSortBy, setAssetSortBy] = useState<'risk' | 'temp' | 'fail'>('risk');
  const [assetSortDesc, setAssetSortDesc] = useState(true);

  useEffect(() => {
    const run = async () => {
      try {
        setLoading(true);
        const res = await fetch('/api/pdm/top-assets');
        if (!res.ok) throw new Error('Failed to fetch assets');
        setAssets(await res.json());
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load assets');
      } finally {
        setLoading(false);
      }
    };
    run();
  }, []);

  // Keep the station filter in sync when arriving via a station drill-through.
  useEffect(() => {
    const s = searchParams.get('station');
    if (s) setAssetStation(s);
  }, [searchParams]);

  const isSensored = (a: Asset) => Boolean(a.has_sensor) || a.bearing_temp_latest != null;

  const filteredAssets = assets.filter((a) => {
    if (assetStation && a.station_id !== assetStation) return false;
    if (assetStatus && a.status !== assetStatus) return false;
    if (sensorsOnly && !isSensored(a)) return false;
    if (assetSearch && !a.asset_name.toLowerCase().includes(assetSearch.toLowerCase())) return false;
    return true;
  });

  const sortedAssets = [...filteredAssets].sort((a, b) => {
    const key = assetSortBy === 'risk' ? 'risk_score' : assetSortBy === 'temp' ? 'bearing_temp_latest' : 'failure_prob_30d';
    const aVal = (a[key] as number) || 0;
    const bVal = (b[key] as number) || 0;
    return assetSortDesc ? bVal - aVal : aVal - bVal;
  });

  const uniqueStations = Array.from(new Set(assets.map((a) => a.station_id)));
  const uniqueStatuses = Array.from(new Set(assets.map((a) => a.status)));

  const handleAssetSort = (col: 'risk' | 'temp' | 'fail') => {
    if (assetSortBy === col) setAssetSortDesc(!assetSortDesc);
    else { setAssetSortBy(col); setAssetSortDesc(true); }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Asset Worklist</h1>
        <p className="text-sm text-muted-foreground mt-1">Prioritized by risk. Click any asset to open its detail.</p>
      </div>

      {error && (
        <Alert className="bg-destructive/10 border-destructive/30 text-destructive">{error}</Alert>
      )}

      <Card>
        <CardContent className="pt-6 space-y-4">
          {/* Filters */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <input
              type="text"
              placeholder="Search asset..."
              value={assetSearch}
              onChange={(e) => setAssetSearch(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <select
              value={assetStation}
              onChange={(e) => setAssetStation(e.target.value)}
              className="px-3 py-2 text-sm border border-border rounded-md bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">All Stations</option>
              {uniqueStations.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select
              value={assetStatus}
              onChange={(e) => setAssetStatus(e.target.value)}
              className="px-3 py-2 text-sm border border-border rounded-md bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">All Statuses</option>
              {uniqueStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={sensorsOnly}
                onChange={(e) => setSensorsOnly(e.target.checked)}
                className="rounded border border-border"
              />
              <span>Sensored only</span>
            </label>
            <div className="text-sm text-muted-foreground flex items-center justify-end font-medium">
              {sortedAssets.length} assets
            </div>
          </div>

          {/* Table */}
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
            </div>
          ) : sortedAssets.length === 0 ? (
            <p className="text-muted-foreground text-sm text-center py-8">No assets match the filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground text-xs font-semibold">
                    <th className="pb-3 text-left">Asset</th>
                    <th className="pb-3 text-left">Station</th>
                    <th className="pb-3 text-left">Class</th>
                    <th className="pb-3 text-center">Sensors</th>
                    <th className="pb-3 text-right cursor-pointer hover:text-foreground" onClick={() => handleAssetSort('temp')}>
                      Bearing Temp {assetSortBy === 'temp' && (assetSortDesc ? '↓' : '↑')}
                    </th>
                    <th className="pb-3 text-right">Temp ROC</th>
                    <th className="pb-3 text-right">Vibration</th>
                    <th className="pb-3 text-right cursor-pointer hover:text-foreground" onClick={() => handleAssetSort('fail')}>
                      Fail 30d {assetSortBy === 'fail' && (assetSortDesc ? '↓' : '↑')}
                    </th>
                    <th className="pb-3 text-right cursor-pointer hover:text-foreground" onClick={() => handleAssetSort('risk')}>
                      Risk {assetSortBy === 'risk' && (assetSortDesc ? '↓' : '↑')}
                    </th>
                    <th className="pb-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedAssets.map((asset) => (
                    <tr
                      key={asset.asset_id}
                      onClick={() => navigate(`/asset/${asset.asset_id}`)}
                      className="border-b hover:bg-muted/50 transition-colors cursor-pointer"
                      title="Open asset detail"
                    >
                      <td className="py-3 font-medium text-foreground">{asset.asset_name}</td>
                      <td className="py-3 text-muted-foreground">{asset.station_id}</td>
                      <td className="py-3 text-muted-foreground">{asset.asset_class}</td>
                      <td className="py-3 text-center">
                        {isSensored(asset) ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--brand-green)' }}>
                            <Wifi className="w-3 h-3" /> Live
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-3 text-right">{asset.bearing_temp_latest != null ? `${asset.bearing_temp_latest.toFixed(1)}°F` : 'N/A'}</td>
                      <td className="py-3 text-right">{asset.bearing_temp_roc_per_day != null ? asset.bearing_temp_roc_per_day.toFixed(2) : 'N/A'}</td>
                      <td className="py-3 text-right">{asset.vibration_latest != null ? asset.vibration_latest.toFixed(2) : 'N/A'}</td>
                      <td className="py-3 text-right">{((asset.failure_prob_30d || 0) * 100).toFixed(1)}%</td>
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
          )}
        </CardContent>
      </Card>
    </div>
  );
}
