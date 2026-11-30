/**
 * Asset Detail: one asset's scores, ML predictions, AI recommendation, live telemetry, and work
 * orders, with a form to request maintenance. Route: /asset/:assetId.
 *
 * Tabs
 *   Overview         score tiles, ML predictions, AI recommendation
 *   Live Telemetry   historian charts, or a "no sensors" note
 *   Work Orders      CMMS history, requests raised for this asset, and the create-request form
 *
 * Loading and polling live in useAssetData. This page owns the tab, the create-request form,
 * and the success toast.
 *
 * API routes
 *   GET  /api/pdm/asset/:id                      health row (polled)
 *   GET  /api/pdm/telemetry/:id/:measure         historian series (polled)
 *   GET  /api/pdm/work-orders/:id                CMMS history (once)
 *   GET  /api/pdm/ai-recommendation/:id          LLM recommendation (once)
 *   GET  /api/pdm/work-order-requests            requests for this asset (on load and after submit)
 *   POST /api/pdm/work-order-requests            submit a new request
 */
import { useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import {
  Button,
  Badge,
  Alert,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TooltipProvider,
} from '@databricks/appkit-ui/react';
import { AlertTriangle, AlertCircle, CheckCircle, ArrowLeft, Activity, Gauge, Wifi } from 'lucide-react';
import { getStatusVariant } from '../../lib/status';
import { useAssetData } from './useAssetData';
import { ScoreCard } from './components/ScoreCard';
import { MlPredictionsCard } from './components/MlPredictionsCard';
import { AIRecommendationCard } from './components/AIRecommendationCard';
import { TelemetryPanel } from './components/TelemetryPanel';
import { WorkOrderHistoryCard } from './components/WorkOrderHistoryCard';
import { WorkOrderRequestsCard } from './components/WorkOrderRequestsCard';
import { CreateWorkOrderCard } from './components/CreateWorkOrderCard';

// Larger than the list-page icon, and unknown statuses get no icon at all.
function getHeaderStatusIcon(status: string) {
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
}

export function AssetDetailPage() {
  const navigate = useNavigate();
  // The route always supplies assetId. The default only keeps its type a string.
  const { assetId = 'MRS4-IDFANE' } = useParams();
  const {
    asset,
    bearingTrend,
    vibrationTrend,
    motorCurrentTrend,
    workOrders,
    aiRecommendation,
    requests,
    loading,
    error,
    setError,
    refreshRequests,
  } = useAssetData(assetId);

  // Controlled so the AI card can switch to the Work Orders tab.
  const [activeTab, setActiveTab] = useState('overview');
  // Create-request form state. It lives here, not in the form card, because the AI card pre-fills it from the Overview tab.
  const [woNote, setWoNote] = useState('');
  const [woPriority, setWoPriority] = useState('medium');
  const [woSubmitting, setWoSubmitting] = useState(false);
  const [woToast, setWoToast] = useState<string | null>(null);

  const handleCreateWorkOrder = async () => {
    if (!asset) return;
    try {
      setWoSubmitting(true);
      const res = await fetch('/api/pdm/work-order-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // A note the engineer typed wins. Otherwise the AI recommendation is the recommended action.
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
      await refreshRequests();
      setActiveTab('workorders');
      // The confirmation clears itself after six seconds.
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

  // Skeleton until the first live fetch finishes. Later polls do not set loading, so the page does not flicker.
  if (loading || !asset) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" onClick={() => void navigate('/')} className="gap-2 mb-2">
          <ArrowLeft className="w-4 h-4" />
          Back to Fleet
        </Button>
        <Skeleton className="h-40" />
      </div>
    );
  }

  // The Tooltip components on the score cards need a provider above them.
  return (
    <TooltipProvider>
      <div className="space-y-4">
        {woToast && (
          <Alert className="bg-primary/10 border-primary/30 text-primary flex items-center gap-2">
            <CheckCircle className="w-4 h-4 flex-none" />
            {woToast}
          </Alert>
        )}

        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <Button variant="ghost" onClick={() => void navigate('/')} className="gap-2 mb-3 h-auto p-0">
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
              {getHeaderStatusIcon(asset.status)}
              {asset.status}
            </Badge>
          </div>
        </div>

        {error && <Alert className="bg-destructive/10 border-destructive/30 text-destructive">{error}</Alert>}

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="telemetry">Live Telemetry</TabsTrigger>
            <TabsTrigger value="workorders">Work Orders</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <ScoreCard label="Health Score" value={asset.health_score} type="health" icon={Activity} />
              <ScoreCard label="Risk Score" value={asset.risk_score} type="risk" icon={AlertTriangle} />
              <ScoreCard label="Criticality" value={asset.criticality_score} type="criticality" icon={Gauge} />
            </div>

            <MlPredictionsCard asset={asset} />

            {aiRecommendation && (
              <AIRecommendationCard rec={aiRecommendation} onCreateWorkOrder={startWorkOrderFromAI} />
            )}
          </TabsContent>

          <TabsContent value="telemetry" className="space-y-4">
            <TelemetryPanel
              asset={asset}
              bearingTrend={bearingTrend}
              vibrationTrend={vibrationTrend}
              motorCurrentTrend={motorCurrentTrend}
            />
          </TabsContent>

          <TabsContent value="workorders" className="space-y-4">
            <WorkOrderHistoryCard workOrders={workOrders} />
            <WorkOrderRequestsCard requests={requests} />
            <CreateWorkOrderCard
              priority={woPriority}
              onPriorityChange={setWoPriority}
              note={woNote}
              onNoteChange={setWoNote}
              submitting={woSubmitting}
              onSubmit={() => void handleCreateWorkOrder()}
            />
          </TabsContent>
        </Tabs>
      </div>
    </TooltipProvider>
  );
}
