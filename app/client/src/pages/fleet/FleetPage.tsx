/**
 * Fleet Overview: the landing page. Headline KPIs, the reliability breakdown, a status
 * colour key, and the station grid (worst station first).
 *
 * API routes
 *   GET /api/pdm/fleet-kpis          headline KPI cards (required)
 *   GET /api/pdm/fleet-reliability   status-band counts (optional, see below)
 *   GET /api/pdm/station-status      station grid (required)
 */
import { useEffect, useState } from 'react';
import { Card, CardContent, Skeleton, Alert, TooltipProvider } from '@databricks/appkit-ui/react';
import { AlertTriangle, Zap, Activity, BarChart3 } from 'lucide-react';
import { KpiCard } from './components/KpiCard';
import { StatusLegend } from './components/StatusLegend';
import { StationStatusPanel } from './components/StationStatusPanel';
import type { KPIData, ReliabilityData, StationStatus } from './types';

export function FleetPage() {
  const [kpis, setKpis] = useState<KPIData | null>(null);
  const [reliability, setReliability] = useState<ReliabilityData | null>(null);
  const [stations, setStations] = useState<StationStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [kpiRes, reliabilityRes, stationRes] = await Promise.all([
          fetch('/api/pdm/fleet-kpis'),
          fetch('/api/pdm/fleet-reliability'),
          fetch('/api/pdm/station-status'),
        ]);
        if (!kpiRes.ok || !stationRes.ok) throw new Error('Failed to fetch fleet data');
        setKpis((await kpiRes.json()) as KPIData);
        // The reliability breakdown is secondary: if its route fails, hide the section
        // rather than fail the whole page.
        setReliability(reliabilityRes.ok ? ((await reliabilityRes.json()) as ReliabilityData) : null);
        setStations((await stationRes.json()) as StationStatus[]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load fleet data');
      } finally {
        setLoading(false);
      }
    };
    void fetchData();
  }, []);

  // The KPI row has its own loading check because `kpis` can still be null after `loading` clears on error.
  const kpiLoading = loading || !kpis;

  // KpiCard tooltips need a provider above them.
  return (
    <TooltipProvider>
      <div className="space-y-6">
        <div>
          <h2 className="text-sm font-semibold text-muted-foreground mb-3 uppercase tracking-wide">Fleet Overview</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {kpiLoading ? (
              // Placeholder tiles have no identity, so positional keys are fine here.
              Array.from({ length: 4 }).map((_, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <Skeleton key={i} className="h-24" />
              ))
            ) : (
              <>
                <KpiCard
                  label="Assets Needing Attention"
                  value={kpis.assets_needing_attention}
                  icon={<AlertTriangle className="w-4 h-4" style={{ color: 'var(--status-hi)' }} />}
                  accentColor="var(--status-hi)"
                />
                <KpiCard
                  label="Open Emergency WOs"
                  value={kpis.open_emergency_work_orders}
                  icon={<Zap className="w-4 h-4" style={{ color: 'var(--status-mid)' }} />}
                  accentColor="var(--status-mid)"
                />
                <KpiCard
                  label="Fleet Avg Health"
                  value={kpis.fleet_avg_health}
                  icon={<Activity className="w-4 h-4" style={{ color: 'var(--brand-blue)' }} />}
                  accentColor="var(--brand-blue)"
                />
                <KpiCard
                  label="Assets Monitored"
                  value={kpis.assets_monitored}
                  icon={<BarChart3 className="w-4 h-4" style={{ color: 'var(--status-ok)' }} />}
                  accentColor="var(--status-ok)"
                />
              </>
            )}
          </div>
        </div>

        {reliability && !loading && (
          <div>
            <h2 className="text-sm font-semibold text-muted-foreground mb-3 uppercase tracking-wide">
              Reliability Breakdown
            </h2>
            <Card>
              <CardContent className="pt-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                  <div>
                    <div className="text-xs text-muted-foreground font-medium">Assets Healthy</div>
                    <div className="text-2xl font-bold mt-1" style={{ color: 'var(--brand-blue)' }}>
                      {reliability.pct_assets_healthy}%
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground font-medium">Healthy Assets</div>
                    <div className="text-2xl font-bold mt-1" style={{ color: 'var(--status-ok)' }}>
                      {reliability.healthy_assets}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground font-medium">Warning Assets</div>
                    <div className="text-2xl font-bold mt-1" style={{ color: 'var(--status-mid)' }}>
                      {reliability.warning_assets}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground font-medium">Critical Assets</div>
                    <div className="text-2xl font-bold mt-1" style={{ color: 'var(--status-hi)' }}>
                      {reliability.critical_assets}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {error && <Alert className="bg-destructive/10 border-destructive/30 text-destructive">{error}</Alert>}

        <StatusLegend />

        <StationStatusPanel stations={stations} loading={loading} />
      </div>
    </TooltipProvider>
  );
}
