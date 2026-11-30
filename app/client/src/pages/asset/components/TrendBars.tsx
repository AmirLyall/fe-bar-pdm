/**
 * Bar strip for the vibration and motor-current trends. It shows the latest 50 samples, and each
 * bar's height is relative to the largest value in the whole 48-hour series.
 *
 * The scale comes from the full series, not the 50 bars drawn, so a bar means the same thing as
 * the window slides. The `max(…, 1)` floor stops an all-zero series from dividing by zero.
 */
import type { TelemetryPoint } from '../types';

interface TrendBarsProps {
  data: TelemetryPoint[];
  color: string;
  emptyLabel: string;
}

export function TrendBars({ data, color, emptyLabel }: TrendBarsProps) {
  if (data.length === 0) {
    return (
      <div className="h-32 bg-muted rounded flex items-center justify-center text-muted-foreground text-sm">
        {emptyLabel}
      </div>
    );
  }

  const maxVal = Math.max(...data.map((p) => p.value), 1);
  return (
    <div className="h-32 bg-muted rounded p-4 flex items-end gap-1">
      {data.slice(-50).map((point, idx) => (
        // Bars are positional: the nth bar is the nth-latest sample, so index keys are correct here.
        <div
          // eslint-disable-next-line react/no-array-index-key
          key={idx}
          className="flex-1 rounded-t"
          style={{ height: `${(point.value / maxVal) * 100}%`, background: color }}
        />
      ))}
    </div>
  );
}
