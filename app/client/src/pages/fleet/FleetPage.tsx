import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Card, CardContent, Skeleton, Badge, Alert, Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@databricks/appkit-ui/react';
import { AlertTriangle, AlertCircle, CheckCircle, Zap, Activity, BarChart3, Info, ChevronRight } from 'lucide-react';

const KPI_DEFINITIONS: Record<string, string> = {
  'Assets Needing Attention': 'Count of assets with a Risk Score ≥ 70 — the highest-urgency tier requiring immediate review.',
  'Open Emergency WOs': 'Open emergency (breakdown) work orders across the fleet. A leading indicator of unplanned downtime.',
  'Fleet Avg Health': 'Average Health Score across all monitored assets (0–100). Higher is healthier.',
  'Assets Monitored': 'Assets with live sensor coverage feeding the condition model.',
};

interface KPIData {
  assets_needing_attention: number;
  open_emergency_work_orders: number;
  fleet_avg_health: number;
  assets_monitored: number;
}

interface ReliabilityData {
  fleet_health: number;
  total_assets: number;
  critical_assets: number;
  warning_assets: number;
  healthy_assets: number;
  pct_assets_healthy: number;
}

interface StationStatus {
  station_id: string;
  max_risk_score: number;
  status: string;
  asset_count: number;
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

interface KPICardProps {
  label: string;
  value: number;
  icon: React.ReactNode;
  accentColor: string;
}

function KPICard({ label, value, icon, accentColor }: KPICardProps) {
  const def = KPI_DEFINITIONS[label];
  return (
    <Card className="overflow-hidden">
      <div className="h-1 w-full" style={{ background: accentColor }} />
      <CardContent className="pt-5 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <div className="text-3xl font-bold" style={{ color: accentColor }}>{value}</div>
            <div className="text-xs text-muted-foreground mt-2 font-medium flex items-center gap-1.5">
              {label}
              {def && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button type="button" aria-label={`${label} definition`} className="inline-flex text-muted-foreground/70 hover:text-foreground">
                      <Info className="w-3.5 h-3.5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs text-xs leading-relaxed">{def}</TooltipContent>
                </Tooltip>
              )}
            </div>
          </div>
          <div className="flex-none p-2 rounded-md" style={{ background: `${accentColor}15` }}>{icon}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function StatusLegend() {
  const statuses = [
    { label: 'Needs attention', desc: 'Risk ≥70', color: 'var(--status-hi)' },
    { label: 'Warning', desc: 'Risk 45–69', color: 'var(--status-mid)' },
    { label: 'Monitor', desc: 'Risk 25–44', color: 'var(--status-lo)' },
    { label: 'Healthy', desc: 'Risk <25', color: 'var(--status-ok)' },
  ];
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {statuses.map((s) => (
            <div key={s.label} className="flex items-start gap-3">
              <div className="w-3 h-3 rounded-full flex-none mt-1" style={{ background: s.color }} />
              <div>
                <div className="text-sm font-medium text-foreground">{s.label}</div>
                <div className="text-xs text-muted-foreground">{s.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function FleetPage() {
  const navigate = useNavigate();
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
        setKpis(await kpiRes.json());
        setReliability(reliabilityRes.ok ? await reliabilityRes.json() : null);
        setStations(await stationRes.json());
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load fleet data');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const kpiLoading = loading || !kpis;

  return (
    <TooltipProvider>
    <div className="space-y-6">
      <div>
        <h2 className="text-sm font-semibold text-muted-foreground mb-3 uppercase tracking-wide">Fleet Overview</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {kpiLoading ? (
            Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)
          ) : (
            <>
              <KPICard label="Assets Needing Attention" value={kpis.assets_needing_attention} icon={<AlertTriangle className="w-4 h-4" style={{ color: 'var(--status-hi)' }} />} accentColor="var(--status-hi)" />
              <KPICard label="Open Emergency WOs" value={kpis.open_emergency_work_orders} icon={<Zap className="w-4 h-4" style={{ color: 'var(--status-mid)' }} />} accentColor="var(--status-mid)" />
              <KPICard label="Fleet Avg Health" value={kpis.fleet_avg_health} icon={<Activity className="w-4 h-4" style={{ color: 'var(--brand-blue)' }} />} accentColor="var(--brand-blue)" />
              <KPICard label="Assets Monitored" value={kpis.assets_monitored} icon={<BarChart3 className="w-4 h-4" style={{ color: 'var(--status-ok)' }} />} accentColor="var(--status-ok)" />
            </>
          )}
        </div>
      </div>

      {reliability && !loading && (
        <div>
          <h2 className="text-sm font-semibold text-muted-foreground mb-3 uppercase tracking-wide">Reliability Breakdown</h2>
          <Card>
            <CardContent className="pt-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                <div>
                  <div className="text-xs text-muted-foreground font-medium">Assets Healthy</div>
                  <div className="text-2xl font-bold mt-1" style={{ color: 'var(--brand-blue)' }}>{reliability.pct_assets_healthy}%</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground font-medium">Healthy Assets</div>
                  <div className="text-2xl font-bold mt-1" style={{ color: 'var(--status-ok)' }}>{reliability.healthy_assets}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground font-medium">Warning Assets</div>
                  <div className="text-2xl font-bold mt-1" style={{ color: 'var(--status-mid)' }}>{reliability.warning_assets}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground font-medium">Critical Assets</div>
                  <div className="text-2xl font-bold mt-1" style={{ color: 'var(--status-hi)' }}>{reliability.critical_assets}</div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {error && (
        <Alert className="bg-destructive/10 border-destructive/30 text-destructive">{error}</Alert>
      )}

      <StatusLegend />

      <div>
        <h2 className="text-sm font-semibold text-muted-foreground mb-3 uppercase tracking-wide">Station Status (Worst First)</h2>
        <Card>
          <CardContent className="pt-6">
            {loading ? (
              <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
            ) : stations.length === 0 ? (
              <p className="text-muted-foreground text-sm">No stations found</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {stations.map((station, idx) => (
                  <button
                    type="button"
                    key={`${station.station_id}-${idx}`}
                    onClick={() => navigate(`/assets?station=${encodeURIComponent(station.station_id)}`)}
                    className="text-left border rounded-lg p-4 hover:bg-muted/50 hover:border-primary/40 transition-colors cursor-pointer group"
                    title={`View ${station.station_id} assets`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-sm flex items-center gap-1">
                          {station.station_id}
                          <ChevronRight className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                        <div className="text-xs text-muted-foreground mt-2">
                          Risk: <span className="font-semibold">{station.max_risk_score}</span> • Assets: <span className="font-semibold">{station.asset_count}</span>
                        </div>
                      </div>
                      <Badge variant={getStatusVariant(station.status)} className="gap-1 whitespace-nowrap">
                        {getStatusIcon(station.status)}
                        <span className="text-xs">{station.status}</span>
                      </Badge>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
    </TooltipProvider>
  );
}
