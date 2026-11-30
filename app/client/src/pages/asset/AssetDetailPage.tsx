import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import { Card, CardContent, CardHeader, CardTitle, Skeleton, Button, Badge, Alert, Textarea, Tabs, TabsContent, TabsList, TabsTrigger, Tooltip, TooltipTrigger, TooltipContent, TooltipProvider, Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from '@databricks/appkit-ui/react';
import { AlertTriangle, AlertCircle, CheckCircle, ArrowLeft, Zap, Activity, Gauge, Wifi, WifiOff, Info, ClipboardList } from 'lucide-react';

const SCORE_DEFINITIONS = {
  health: 'Health Score (0–100): composite condition index from sensor trends, ML predictions, and work-order history. Higher is healthier — the inverse of risk.',
  risk: 'Risk Score (0–100): likelihood and impact of failure in the near term. Higher means more urgent. Drives the asset status thresholds (Healthy / Monitor / Warning / Needs attention).',
  criticality: 'Criticality (0–100): how consequential this asset is to operations if it fails — redundancy, safety, and generation impact. Independent of current condition.',
};

const WO_STATUS_VARIANT: Record<string, 'default' | 'destructive' | 'secondary' | 'outline'> = {
  Submitted: 'secondary',
  Approved: 'default',
  Rejected: 'destructive',
  Scheduled: 'outline',
  'In Progress': 'secondary',
  Completed: 'default',
};

interface WorkOrderRequest {
  wo_req_id: number;
  asset_id: string;
  priority: string;
  recommended_action: string | null;
  status: string;
  requested_by: string;
  reviewer: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
}

interface AssetHealth {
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

interface TelemetryPoint {
  event_time_micros: number;
  value: number;
  quality: string;
  source: string;
}

interface WorkOrder {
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

interface AIRecommendation {
  asset_id: string;
  recommendation: string;
  urgency: string;
  failure_probability: string;
  bearing_temperature: string;
  temperature_rate_of_change: string;
  model: string;
  timestamp: string;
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
    case 'Needs attention':
      return <AlertTriangle className="w-4 h-4" />;
    case 'Warning':
      return <AlertCircle className="w-4 h-4" />;
    case 'Healthy':
      return <CheckCircle className="w-4 h-4" />;
    default:
      return null;
  }
};

const getScoreColor = (score: number, type: 'health' | 'risk' | 'criticality'): string => {
  if (type === 'health') {
    if (score >= 70) return 'var(--status-ok)';
    if (score >= 50) return 'var(--status-lo)';
    if (score >= 30) return 'var(--status-mid)';
    return 'var(--status-hi)';
  }
  if (type === 'risk') {
    if (score <= 30) return 'var(--status-ok)';
    if (score <= 50) return 'var(--status-lo)';
    if (score <= 70) return 'var(--status-mid)';
    return 'var(--status-hi)';
  }
  if (type === 'criticality') {
    if (score >= 70) return 'var(--status-hi)';
    if (score >= 50) return 'var(--status-mid)';
    if (score >= 30) return 'var(--status-lo)';
    return 'var(--status-ok)';
  }
  return 'var(--brand-blue)';
};

interface ScoreCardProps {
  label: string;
  value: number;
  icon: React.ReactNode;
  type: 'health' | 'risk' | 'criticality';
}

function ScoreCard({ label, value, icon, type }: ScoreCardProps) {
  const color = getScoreColor(value, type);
  return (
    <Card className="overflow-hidden">
      <CardContent className="pt-5 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <div className="text-xs text-muted-foreground font-medium flex items-center gap-1.5">
              {label}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" aria-label={`${label} definition`} className="inline-flex text-muted-foreground/70 hover:text-foreground">
                    <Info className="w-3.5 h-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs text-xs leading-relaxed">{SCORE_DEFINITIONS[type]}</TooltipContent>
              </Tooltip>
            </div>
            <div
              className="text-4xl font-bold mt-2"
              style={{ color }}
            >
              {value}
            </div>
          </div>
          <div
            className="flex-none p-2 rounded-md"
            style={{ background: `${color}15` }}
          >
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

interface LineChartProps {
  data: TelemetryPoint[];
  height?: number;
  yMin?: number;
  yMax?: number;
  warningThreshold?: number;
  alarmThreshold?: number;
}

function BearingTempChart({ data, height = 200, yMin = 140, yMax = 200, warningThreshold = 175, alarmThreshold = 185 }: LineChartProps) {
  const padding = { top: 16, right: 40, bottom: 28, left: 60 };
  const width = 1000;
  const chartHeight = height - padding.top - padding.bottom;

  if (data.length === 0) {
    return (
      <div className="h-64 bg-muted rounded flex items-center justify-center text-muted-foreground">
        No data available
      </div>
    );
  }

  const lastPoints = data.slice(-80);
  const xScale = (i: number) => (i / Math.max(lastPoints.length - 1, 1)) * (width - padding.left - padding.right);
  const yScale = (value: number) => {
    const range = yMax - yMin;
    return ((yMax - value) / range) * chartHeight;
  };

  const points = lastPoints.map((point, idx) => ({
    x: padding.left + xScale(idx),
    y: padding.top + yScale(point.value),
    value: point.value,
  }));

  const pathString = points.length > 0 ? `M ${points.map((p) => `${p.x} ${p.y}`).join(' L ')}` : '';

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" preserveAspectRatio="xMidYMid meet" style={{ maxHeight: '360px' }}>
        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
          const y = padding.top + pct * chartHeight;
          return (
            <g key={`gridline-${idx}`}>
              <line x1={padding.left} y1={y} x2={width - padding.right} y2={y} stroke="#e5e7eb" strokeWidth="1" />
              <text
                x={padding.left - 2}
                y={y + 1}
                fontSize="9"
                fill="#9ca3af"
                textAnchor="end"
                dominantBaseline="middle"
              >
                {Math.round(yMax - pct * (yMax - yMin))}°F
              </text>
            </g>
          );
        })}

        {/* Alarm band (red) */}
        <rect
          x={padding.left}
          y={padding.top + yScale(alarmThreshold)}
          width={width - padding.left - padding.right}
          height={yScale(yMin) - yScale(alarmThreshold)}
          fill="#fca5a5"
          opacity="0.15"
        />

        {/* Warning band (yellow) */}
        <rect
          x={padding.left}
          y={padding.top + yScale(warningThreshold)}
          width={width - padding.left - padding.right}
          height={yScale(alarmThreshold) - yScale(warningThreshold)}
          fill="#fde047"
          opacity="0.15"
        />

        {/* Warning threshold line */}
        <line
          x1={padding.left}
          y1={padding.top + yScale(warningThreshold)}
          x2={width - padding.right}
          y2={padding.top + yScale(warningThreshold)}
          stroke="#f2a900"
          strokeWidth="1.5"
          strokeDasharray="7,5"
        />

        {/* Alarm threshold line */}
        <line
          x1={padding.left}
          y1={padding.top + yScale(alarmThreshold)}
          x2={width - padding.right}
          y2={padding.top + yScale(alarmThreshold)}
          stroke="#d14124"
          strokeWidth="1.5"
          strokeDasharray="7,5"
        />

        {/* Line series */}
        <path d={pathString} stroke="var(--brand-blue)" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />

        {/* Area under line */}
        <defs>
          <linearGradient id="tempGradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--brand-blue)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--brand-blue)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d={`${pathString} L ${padding.left + width - padding.left - padding.right} ${padding.top + chartHeight} L ${padding.left} ${padding.top + chartHeight} Z`}
          fill="url(#tempGradient)"
        />

        {/* Data points */}
        {points.map((point, idx) => (
          <circle key={`point-${idx}`} cx={point.x} cy={point.y} r="1.6" fill="var(--brand-blue)" opacity="0.5" />
        ))}

        {/* Bottom axis labels (time) */}
        {[0, 0.5, 1].map((pct, idx) => {
          const x = padding.left + pct * (width - padding.left - padding.right);
          const pointIdx = Math.floor(pct * (lastPoints.length - 1));
          const point = lastPoints[pointIdx];
          const date = new Date(point.event_time_micros / 1000);
          return (
            <text
              key={`time-${idx}`}
              x={x}
              y={height - 5}
              fontSize="9"
              fill="#9ca3af"
              textAnchor="middle"
            >
              {date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </text>
          );
        })}
      </svg>

      {/* Legend */}
      <div className="flex gap-4 mt-4 text-xs">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded" style={{ background: 'var(--brand-blue)' }} />
          <span className="text-muted-foreground">Temperature</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 border-2" style={{ borderColor: '#f2a900', background: '#fde047', opacity: 0.5 }} />
          <span className="text-muted-foreground">Warning (175°F)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 border-2" style={{ borderColor: '#d14124', background: '#fca5a5', opacity: 0.5 }} />
          <span className="text-muted-foreground">Alarm (185°F)</span>
        </div>
      </div>
    </div>
  );
}

export function AssetDetailPage() {
  const navigate = useNavigate();
  const { assetId = 'MRS4-IDFANE' } = useParams();

  const [asset, setAsset] = useState<AssetHealth | null>(null);
  const [bearingTrend, setBearingTrend] = useState<TelemetryPoint[]>([]);
  const [vibrationTrend, setVibrationTrend] = useState<TelemetryPoint[]>([]);
  const [motorCurrentTrend, setMotorCurrentTrend] = useState<TelemetryPoint[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [aiRecommendation, setAiRecommendation] = useState<AIRecommendation | null>(null);
  const [requests, setRequests] = useState<WorkOrderRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [woNote, setWoNote] = useState('');
  const [woPriority, setWoPriority] = useState('medium');
  const [woSubmitting, setWoSubmitting] = useState(false);
  const [woToast, setWoToast] = useState<string | null>(null);

  // Live condition data — safe to poll (sensor trends + health genuinely update).
  const fetchLiveData = async () => {
    try {
      const [assetRes, bearingRes, vibRes, motorRes] = await Promise.all([
        fetch(`/api/pdm/asset/${assetId}`),
        fetch(`/api/pdm/telemetry/${assetId}/bearing_temp`),
        fetch(`/api/pdm/telemetry/${assetId}/vibration`),
        fetch(`/api/pdm/telemetry/${assetId}/motor_current`),
      ]);
      if (!assetRes.ok) throw new Error('Asset not found');
      setAsset(await assetRes.json());
      if (bearingRes.ok) setBearingTrend(await bearingRes.json());
      if (vibRes.ok) setVibrationTrend(await vibRes.json());
      if (motorRes.ok) setMotorCurrentTrend(await motorRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load asset data');
    } finally {
      setLoading(false);
    }
  };

  // Fetched once per asset — the AI recommendation is LLM-generated, so polling it
  // would re-generate different wording every tick and visibly reflow the card.
  const fetchStatic = async () => {
    try {
      const [woRes, aiRes] = await Promise.all([
        fetch(`/api/pdm/work-orders/${assetId}`),
        fetch(`/api/pdm/ai-recommendation/${assetId}`),
      ]);
      if (woRes.ok) setWorkOrders(await woRes.json());
      if (aiRes.ok) setAiRecommendation(await aiRes.json());
    } catch {
      /* non-fatal; live data drives the error banner */
    }
  };

  const fetchRequests = async () => {
    try {
      const res = await fetch(`/api/pdm/work-order-requests?asset_id=${assetId}`);
      if (res.ok) setRequests(await res.json());
    } catch {
      /* non-fatal */
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchLiveData();
    fetchStatic();
    fetchRequests();
    const interval = setInterval(fetchLiveData, 8000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId]);

  const handleCreateWorkOrder = async () => {
    if (!asset) return;
    try {
      setWoSubmitting(true);
      const res = await fetch('/api/pdm/work-order-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asset_id: asset.asset_id,
          asset_name: asset.asset_name,
          station_id: asset.station_id,
          priority: woPriority,
          recommended_action: woNote || aiRecommendation?.recommendation || null,
          ai_recommendation: aiRecommendation?.recommendation || null,
          requested_by: 'Reliability Engineer',
        }),
      });
      if (!res.ok) throw new Error('Failed to create work order');
      setWoNote('');
      setWoToast('Work order submitted for review by the Maintenance Planner.');
      await fetchRequests();
      setActiveTab('workorders');
      setTimeout(() => setWoToast(null), 6000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create work order');
    } finally {
      setWoSubmitting(false);
    }
  };

  // Pre-fill the request from the AI recommendation and jump to the Work Orders tab.
  const startWorkOrderFromAI = () => {
    if (aiRecommendation) {
      setWoPriority(aiRecommendation.urgency || 'medium');
      setWoNote(aiRecommendation.recommendation || '');
    }
    setActiveTab('workorders');
  };

  if (loading || !asset) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" onClick={() => navigate('/')} className="gap-2 mb-2">
          <ArrowLeft className="w-4 h-4" />
          Back to Fleet
        </Button>
        <Skeleton className="h-40" />
      </div>
    );
  }

  const hasSensorData = asset.has_sensor && (bearingTrend.length > 0 || vibrationTrend.length > 0 || motorCurrentTrend.length > 0);

  return (
    <TooltipProvider>
    <div className="space-y-4">
      {woToast && (
        <Alert className="bg-primary/10 border-primary/30 text-primary flex items-center gap-2">
          <CheckCircle className="w-4 h-4 flex-none" />
          {woToast}
        </Alert>
      )}
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <Button variant="ghost" onClick={() => navigate('/')} className="gap-2 mb-3 h-auto p-0">
            <ArrowLeft className="w-4 h-4" />
            <span className="text-sm">Back to Fleet</span>
          </Button>
          <h1 className="text-3xl font-bold">{asset.asset_name}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {asset.unit_id} • {asset.station_id} • {asset.asset_class}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {asset.has_sensor && (
            <Badge variant="outline" className="gap-1">
              <Wifi className="w-3 h-3" />
              <span className="text-xs">Live</span>
            </Badge>
          )}
          <Badge variant={getStatusVariant(asset.status)} className="gap-2 text-base px-3 py-1.5">
            {getStatusIcon(asset.status)}
            {asset.status}
          </Badge>
        </div>
      </div>

      {error && (
        <Alert className="bg-destructive/10 border-destructive/30 text-destructive">
          {error}
        </Alert>
      )}

      {/* Tabbed Interface */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="telemetry">Live Telemetry</TabsTrigger>
          <TabsTrigger value="workorders">Work Orders</TabsTrigger>
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview" className="space-y-4">
          {/* Score Tiles */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <ScoreCard
              label="Health Score"
              value={asset.health_score}
              icon={<Activity className="w-5 h-5" style={{ color: getScoreColor(asset.health_score, 'health') }} />}
              type="health"
            />
            <ScoreCard
              label="Risk Score"
              value={asset.risk_score}
              icon={<AlertTriangle className="w-5 h-5" style={{ color: getScoreColor(asset.risk_score, 'risk') }} />}
              type="risk"
            />
            <ScoreCard
              label="Criticality"
              value={asset.criticality_score}
              icon={<Gauge className="w-5 h-5" style={{ color: getScoreColor(asset.criticality_score, 'criticality') }} />}
              type="criticality"
            />
          </div>

          {/* Prediction Panel with ML Attribution */}
          <Card className="border border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Zap className="w-4 h-4" style={{ color: 'var(--status-mid)' }} />
                ML Model Predictions
              </CardTitle>
              <div className="text-xs text-muted-foreground mt-1">Generated by: pdm_failure_prob@prod • pdm_anomaly@prod</div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <div className="text-xs text-muted-foreground font-medium">Failure Probability (30d)</div>
                <div
                  className="text-3xl font-bold mt-2"
                  style={{ color: 'var(--status-hi)' }}
                >
                  {((asset.failure_prob_30d || 0) * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium">Predicted Time to Failure</div>
                <div
                  className="text-3xl font-bold mt-2"
                  style={{ color: 'var(--status-mid)' }}
                >
                  {asset.predicted_ttf_days?.toFixed(1) || 'N/A'} <span className="text-sm">days</span>
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium">Anomaly Score</div>
                <div
                  className="text-3xl font-bold mt-2"
                  style={{ color: 'var(--brand-blue)' }}
                >
                  {asset.anomaly_score?.toFixed(2) || 'N/A'}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* AI Maintenance Recommendation */}
          {aiRecommendation && (
            <Card className="border border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Zap className="w-4 h-4" style={{ color: 'var(--status-mid)' }} />
                  AI Maintenance Recommendation
                </CardTitle>
                <div className="text-xs text-muted-foreground mt-1">Model: {aiRecommendation.model || 'Databricks Foundation Model'}</div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-4 bg-muted rounded-lg border">
                  <div className="text-sm text-foreground">{aiRecommendation.recommendation}</div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                  <div>
                    <div className="text-muted-foreground font-medium">Urgency</div>
                    <Badge variant="outline" className="mt-1">
                      {aiRecommendation.urgency}
                    </Badge>
                  </div>
                  <div>
                    <div className="text-muted-foreground font-medium">Failure Risk</div>
                    <div className="mt-1 font-semibold">{aiRecommendation.failure_probability}%</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground font-medium">Bearing Temp</div>
                    <div className="mt-1 font-semibold">{aiRecommendation.bearing_temperature}°F</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground font-medium">Temp ROC</div>
                    <div className="mt-1 font-semibold">{aiRecommendation.temperature_rate_of_change}°F/day</div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 pt-3 border-t">
                  <div className="text-xs text-muted-foreground italic">
                    AI-generated — verify before taking action | Generated: {new Date(aiRecommendation.timestamp).toLocaleString()}
                  </div>
                  <Button size="sm" onClick={startWorkOrderFromAI} className="gap-2 flex-none">
                    <ClipboardList className="w-4 h-4" />
                    Create Work Order
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Live Telemetry Tab */}
        <TabsContent value="telemetry" className="space-y-4">
          {!asset.has_sensor || !hasSensorData ? (
            <Card>
              <CardContent className="pt-12 pb-12 flex flex-col items-center justify-center text-center">
                <WifiOff className="w-12 h-12 text-muted-foreground mb-4 opacity-50" />
                <h3 className="text-base font-semibold text-muted-foreground mb-1">No live sensors on this asset</h3>
                <p className="text-sm text-muted-foreground">
                  Condition is tracked through work-order history and the ML risk model.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Live Bearing Temperature Chart */}
              <Card className="border border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Live Bearing Temperature (historian, continuous)</CardTitle>
                  <div className="flex gap-4 mt-2 text-xs">
                    <div>
                      <span className="text-muted-foreground">Latest: </span>
                      <span className="font-semibold">{asset.bearing_temp_latest?.toFixed(1) || 'N/A'}°F</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">ROC: </span>
                      <span className="font-semibold">{asset.bearing_temp_roc_per_day?.toFixed(2) || 'N/A'}°F/day</span>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <BearingTempChart data={bearingTrend} warningThreshold={175} alarmThreshold={185} />
                </CardContent>
              </Card>

              {/* Vibration Trend */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Vibration Trend (Last 48h)</CardTitle>
                  <div className="text-xs text-muted-foreground mt-1">
                    Latest: <span className="font-semibold">{asset.vibration_latest?.toFixed(2) || 'N/A'}</span> | Max (14d): <span className="font-semibold">{asset.vibration_max_14d?.toFixed(2) || 'N/A'}</span>
                  </div>
                </CardHeader>
                <CardContent>
                  {vibrationTrend.length > 0 ? (
                    <div className="h-32 bg-muted rounded p-4 flex items-end gap-1">
                      {vibrationTrend.slice(-50).map((point, idx) => {
                        const maxVal = Math.max(...vibrationTrend.map(p => p.value), 1);
                        const height = (point.value / maxVal) * 100;
                        return (
                          <div
                            key={idx}
                            className="flex-1 rounded-t"
                            style={{
                              height: `${height}%`,
                              background: 'var(--brand-green)',
                            }}
                          />
                        );
                      })}
                    </div>
                  ) : (
                    <div className="h-32 bg-muted rounded flex items-center justify-center text-muted-foreground text-sm">
                      No vibration data available
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Motor Current Signature */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Motor Current Signature (Last 48h)</CardTitle>
                  <div className="text-xs text-muted-foreground mt-1">
                    Std Dev (Recent): <span className="font-semibold">{asset.motor_current_std_recent?.toFixed(3) || 'N/A'}</span>
                  </div>
                </CardHeader>
                <CardContent>
                  {motorCurrentTrend.length > 0 ? (
                    <div className="h-32 bg-muted rounded p-4 flex items-end gap-1">
                      {motorCurrentTrend.slice(-50).map((point, idx) => {
                        const maxVal = Math.max(...motorCurrentTrend.map(p => p.value), 1);
                        const height = (point.value / maxVal) * 100;
                        return (
                          <div
                            key={idx}
                            className="flex-1 rounded-t"
                            style={{
                              height: `${height}%`,
                              background: 'var(--brand-teal)',
                            }}
                          />
                        );
                      })}
                    </div>
                  ) : (
                    <div className="h-32 bg-muted rounded flex items-center justify-center text-muted-foreground text-sm">
                      No motor current data available
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        {/* Work Orders Tab */}
        <TabsContent value="workorders" className="space-y-4">
          {/* Work Order History */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Work Order History</CardTitle>
            </CardHeader>
            <CardContent>
              {workOrders.length === 0 ? (
                <p className="text-muted-foreground text-sm">No work orders for this asset</p>
              ) : (
                <div className="space-y-3">
                  {workOrders.map((wo) => (
                    <div key={wo.wo_id} className="border rounded-lg p-3 hover:bg-muted/50 transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold text-sm">
                            {wo.wo_type} • <span className="text-muted-foreground">{wo.failure_code}</span>
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">{wo.description}</div>
                        </div>
                        {wo.close_date === null && (
                          <Badge variant="destructive" className="flex-none">OPEN</Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-2 flex flex-wrap gap-4">
                        <div>Open: {new Date(wo.open_date).toLocaleDateString()}</div>
                        {wo.close_date && <div>Closed: {new Date(wo.close_date).toLocaleDateString()}</div>}
                        {wo.labor_hours && <div>Labor: {wo.labor_hours}h</div>}
                        {wo.cost && <div>Cost: ${wo.cost.toLocaleString()}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Requests in the review workflow for this asset */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <ClipboardList className="w-4 h-4" style={{ color: 'var(--primary)' }} />
                Work Order Requests
              </CardTitle>
              <div className="text-xs text-muted-foreground mt-1">
                Submitted here, reviewed by the Maintenance Planner on the Work Orders tab.
              </div>
            </CardHeader>
            <CardContent>
              {requests.length === 0 ? (
                <p className="text-muted-foreground text-sm">No open requests for this asset.</p>
              ) : (
                <div className="space-y-3">
                  {requests.map((r) => (
                    <div key={r.wo_req_id} className="border rounded-lg p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold text-sm flex items-center gap-2">
                            WO-{r.wo_req_id}
                            <Badge variant="outline" className="capitalize">{r.priority}</Badge>
                          </div>
                          {r.recommended_action && (
                            <div className="text-xs text-muted-foreground mt-1 line-clamp-2">{r.recommended_action}</div>
                          )}
                          {r.review_note && (
                            <div className="text-xs mt-1"><span className="text-muted-foreground">Reviewer note: </span>{r.review_note}</div>
                          )}
                        </div>
                        <Badge variant={WO_STATUS_VARIANT[r.status] || 'outline'} className="flex-none">{r.status}</Badge>
                      </div>
                      <div className="text-xs text-muted-foreground mt-2 flex flex-wrap gap-4">
                        <div>By: {r.requested_by}</div>
                        <div>Opened: {new Date(r.created_at).toLocaleDateString()}</div>
                        {r.reviewer && <div>Reviewer: {r.reviewer}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Create a new work-order request */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Create Work Order</CardTitle>
              <div className="text-xs text-muted-foreground mt-1">
                Submits a request for review. Prefilled from the AI recommendation when started from the Overview tab.
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <label className="text-xs text-muted-foreground font-medium">Priority</label>
                    <Select value={woPriority} onValueChange={setWoPriority}>
                      <SelectTrigger className="mt-1">
                        <SelectValue placeholder="Priority" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="critical">Critical</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                        <SelectItem value="low">Low</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground font-medium">Recommended action / notes</label>
                  <Textarea
                    placeholder="Describe the recommended maintenance action..."
                    value={woNote}
                    onChange={(e) => setWoNote(e.target.value)}
                    rows={3}
                    className="mt-1"
                  />
                </div>
                <Button onClick={handleCreateWorkOrder} disabled={woSubmitting} className="w-full gap-2">
                  <ClipboardList className="w-4 h-4" />
                  {woSubmitting ? 'Submitting...' : 'Submit for Review'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
    </TooltipProvider>
  );
}
