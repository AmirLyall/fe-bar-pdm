/**
 * Asset Worklist: every asset in one table, prioritised by risk. Filters and sorting run
 * client-side over the single top-assets response, so changing a filter never hits the server.
 *
 * Route: /assets (optional ?station=<id> from a station card on the fleet page)
 * API:   GET /api/pdm/top-assets
 */
import { useEffect, useState } from 'react';
import { Card, CardContent, Alert } from '@databricks/appkit-ui/react';
import { useSearchParams } from 'react-router';
import { AssetTable } from './components/AssetTable';
import { isSensored, type Asset, type AssetSortKey } from './model';

export function AssetsPage() {
  const [searchParams] = useSearchParams();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [assetStation, setAssetStation] = useState(searchParams.get('station') || '');
  const [assetStatus, setAssetStatus] = useState('');
  const [sensorsOnly, setSensorsOnly] = useState(false);
  const [assetSearch, setAssetSearch] = useState('');
  const [assetSortBy, setAssetSortBy] = useState<AssetSortKey>('risk');
  const [assetSortDesc, setAssetSortDesc] = useState(true);

  useEffect(() => {
    const run = async () => {
      try {
        setLoading(true);
        const res = await fetch('/api/pdm/top-assets');
        if (!res.ok) throw new Error('Failed to fetch assets');
        setAssets((await res.json()) as Asset[]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load assets');
      } finally {
        setLoading(false);
      }
    };
    void run();
  }, []);

  // A station card on the fleet page links here with ?station=, which may change while this page is mounted.
  useEffect(() => {
    const s = searchParams.get('station');
    if (s) setAssetStation(s);
  }, [searchParams]);

  const filteredAssets = assets.filter((a) => {
    if (assetStation && a.station_id !== assetStation) return false;
    if (assetStatus && a.status !== assetStatus) return false;
    if (sensorsOnly && !isSensored(a)) return false;
    if (assetSearch && !a.asset_name.toLowerCase().includes(assetSearch.toLowerCase())) return false;
    return true;
  });

  // Null values sort as 0 so assets without a sensor reading group at the bottom of a descending sort.
  const sortedAssets = [...filteredAssets].sort((a, b) => {
    const key =
      assetSortBy === 'risk' ? 'risk_score' : assetSortBy === 'temp' ? 'bearing_temp_latest' : 'failure_prob_30d';
    const aVal = a[key] || 0;
    const bVal = b[key] || 0;
    return assetSortDesc ? bVal - aVal : aVal - bVal;
  });

  const uniqueStations = Array.from(new Set(assets.map((a) => a.station_id)));
  const uniqueStatuses = Array.from(new Set(assets.map((a) => a.status)));

  const handleAssetSort = (col: AssetSortKey) => {
    if (assetSortBy === col) setAssetSortDesc(!assetSortDesc);
    else {
      setAssetSortBy(col);
      setAssetSortDesc(true);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Asset Worklist</h1>
        <p className="text-sm text-muted-foreground mt-1">Prioritized by risk. Click any asset to open its detail.</p>
      </div>

      {error && <Alert className="bg-destructive/10 border-destructive/30 text-destructive">{error}</Alert>}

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
              {uniqueStations.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={assetStatus}
              onChange={(e) => setAssetStatus(e.target.value)}
              className="px-3 py-2 text-sm border border-border rounded-md bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">All Statuses</option>
              {uniqueStatuses.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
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

          <AssetTable
            assets={sortedAssets}
            loading={loading}
            sortBy={assetSortBy}
            sortDesc={assetSortDesc}
            onSort={handleAssetSort}
          />
        </CardContent>
      </Card>
    </div>
  );
}
