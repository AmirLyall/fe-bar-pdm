/**
 * Loads everything the asset detail screen shows, and keeps the live parts fresh.
 *
 * Polling is split on purpose:
 *   - Live (every 8s): asset health and the three telemetry series. Sensor trends and health
 *     scores genuinely move, so the page should reflect them without a reload.
 *   - Once per asset: work-order history and the AI recommendation. The recommendation is
 *     LLM-generated, so re-fetching it would reword the card on every tick and reflow the layout.
 *   - On load and after a submit: work-order requests. They only change when someone acts on them.
 */
import { useEffect, useState } from 'react';
import type { WorkOrderRequest } from '../../lib/types';
import type { AIRecommendation, AssetHealth, TelemetryPoint, WorkOrder } from './types';

const LIVE_POLL_MS = 8000;

export function useAssetData(assetId: string) {
  const [asset, setAsset] = useState<AssetHealth | null>(null);
  const [bearingTrend, setBearingTrend] = useState<TelemetryPoint[]>([]);
  const [vibrationTrend, setVibrationTrend] = useState<TelemetryPoint[]>([]);
  const [motorCurrentTrend, setMotorCurrentTrend] = useState<TelemetryPoint[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [aiRecommendation, setAiRecommendation] = useState<AIRecommendation | null>(null);
  const [requests, setRequests] = useState<WorkOrderRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // A failed poll sets the error banner. A later successful poll does not clear it.
  const fetchLiveData = async () => {
    try {
      const [assetRes, bearingRes, vibRes, motorRes] = await Promise.all([
        fetch(`/api/pdm/asset/${assetId}`),
        fetch(`/api/pdm/telemetry/${assetId}/bearing_temp`),
        fetch(`/api/pdm/telemetry/${assetId}/vibration`),
        fetch(`/api/pdm/telemetry/${assetId}/motor_current`),
      ]);
      if (!assetRes.ok) throw new Error('Asset not found');
      setAsset((await assetRes.json()) as AssetHealth);
      // Telemetry is optional: an asset without sensors returns no series, and the panel says so.
      if (bearingRes.ok) setBearingTrend((await bearingRes.json()) as TelemetryPoint[]);
      if (vibRes.ok) setVibrationTrend((await vibRes.json()) as TelemetryPoint[]);
      if (motorRes.ok) setMotorCurrentTrend((await motorRes.json()) as TelemetryPoint[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load asset data');
    } finally {
      setLoading(false);
    }
  };

  // Non-fatal: a failure here leaves the section empty. The live data drives the error banner.
  const fetchStatic = async () => {
    try {
      const [woRes, aiRes] = await Promise.all([
        fetch(`/api/pdm/work-orders/${assetId}`),
        fetch(`/api/pdm/ai-recommendation/${assetId}`),
      ]);
      if (woRes.ok) setWorkOrders((await woRes.json()) as WorkOrder[]);
      if (aiRes.ok) setAiRecommendation((await aiRes.json()) as AIRecommendation);
    } catch {
      /* non-fatal; live data drives the error banner */
    }
  };

  const refreshRequests = async () => {
    try {
      const res = await fetch(`/api/pdm/work-order-requests?asset_id=${assetId}`);
      if (res.ok) setRequests((await res.json()) as WorkOrderRequest[]);
    } catch {
      /* non-fatal */
    }
  };

  useEffect(() => {
    setLoading(true);
    void fetchLiveData();
    void fetchStatic();
    void refreshRequests();
    const interval = setInterval(() => void fetchLiveData(), LIVE_POLL_MS);
    return () => clearInterval(interval);
    // The fetchers close over assetId and are rebuilt each render. Only a change of asset should restart the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId]);

  return {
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
  };
}
