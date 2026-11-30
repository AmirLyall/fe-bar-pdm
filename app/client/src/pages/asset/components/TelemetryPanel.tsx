/**
 * Live Telemetry tab: the bearing temperature chart, then vibration and motor-current strips.
 * All three read the historian table (pdm_raw_sensor_events, last 48 hours), which the live
 * poll in useAssetData refreshes every 8 seconds.
 *
 * An asset shows the "no live sensors" state unless it has the sensor flag and at least one series has samples.
 */
import { Card, CardContent, CardHeader, CardTitle } from '@databricks/appkit-ui/react';
import { WifiOff } from 'lucide-react';
import { BearingTempChart } from './BearingTempChart';
import { TrendBars } from './TrendBars';
import type { AssetHealth, TelemetryPoint } from '../types';

// Bearing temperature alarm levels in °F. The chart draws the lines and legend from these.
const BEARING_WARNING_F = 175;
const BEARING_ALARM_F = 185;

interface TelemetryPanelProps {
  asset: AssetHealth;
  bearingTrend: TelemetryPoint[];
  vibrationTrend: TelemetryPoint[];
  motorCurrentTrend: TelemetryPoint[];
}

export function TelemetryPanel({ asset, bearingTrend, vibrationTrend, motorCurrentTrend }: TelemetryPanelProps) {
  const hasSensorData =
    asset.has_sensor && (bearingTrend.length > 0 || vibrationTrend.length > 0 || motorCurrentTrend.length > 0);

  if (!hasSensorData) {
    return (
      <Card>
        <CardContent className="pt-12 pb-12 flex flex-col items-center justify-center text-center">
          <WifiOff className="w-12 h-12 text-muted-foreground mb-4 opacity-50" />
          <h3 className="text-base font-semibold text-muted-foreground mb-1">No live sensors on this asset</h3>
          <p className="text-sm text-muted-foreground">
            Condition is tracked through work-order history and the ML risk model.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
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
          <BearingTempChart data={bearingTrend} warningThreshold={BEARING_WARNING_F} alarmThreshold={BEARING_ALARM_F} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Vibration Trend (Last 48h)</CardTitle>
          <div className="text-xs text-muted-foreground mt-1">
            Latest: <span className="font-semibold">{asset.vibration_latest?.toFixed(2) || 'N/A'}</span> | Max (14d):{' '}
            <span className="font-semibold">{asset.vibration_max_14d?.toFixed(2) || 'N/A'}</span>
          </div>
        </CardHeader>
        <CardContent>
          <TrendBars data={vibrationTrend} color="var(--brand-green)" emptyLabel="No vibration data available" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Motor Current Signature (Last 48h)</CardTitle>
          <div className="text-xs text-muted-foreground mt-1">
            Std Dev (Recent):{' '}
            <span className="font-semibold">{asset.motor_current_std_recent?.toFixed(3) || 'N/A'}</span>
          </div>
        </CardHeader>
        <CardContent>
          <TrendBars data={motorCurrentTrend} color="var(--brand-teal)" emptyLabel="No motor current data available" />
        </CardContent>
      </Card>
    </>
  );
}
