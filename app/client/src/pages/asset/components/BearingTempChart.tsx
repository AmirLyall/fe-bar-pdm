/**
 * Bearing temperature chart for the Live Telemetry tab, drawn as inline SVG with no chart library.
 *
 * Coordinates: the SVG has a fixed viewBox, 1000 units wide and `height` units tall, and scales
 * to the card width. All positions below are in those units.
 *   x  samples are spaced evenly by index across the plot, not by timestamp. A gap in sampling
 *      does not show as a gap.
 *   y  linear from yMin (bottom of the plot) to yMax (top). Values outside that range draw outside the plot.
 * Only the most recent 80 samples are drawn.
 *
 * KNOWN ISSUE, left as it was in this cleanup: the band rectangles are built from the wrong edge.
 * The alarm band runs from the alarm line down to yMin, so it shades below 185°F, not above it.
 * The warning band's height is yScale(alarm) minus yScale(warning). That is negative, because the
 * alarm line sits higher on screen, so the browser does not draw the band at all.
 * The fix is to fill from each threshold up to yMax.
 */
import type { TelemetryPoint } from '../types';

interface BearingTempChartProps {
  data: TelemetryPoint[];
  height?: number;
  yMin?: number;
  yMax?: number;
  warningThreshold: number;
  alarmThreshold: number;
}

export function BearingTempChart({
  data,
  height = 200,
  yMin = 140,
  yMax = 200,
  warningThreshold,
  alarmThreshold,
}: BearingTempChartProps) {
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
  // Index to x offset within the plot. max(…, 1) avoids dividing by zero when only one sample exists.
  const xScale = (i: number) => (i / Math.max(lastPoints.length - 1, 1)) * (width - padding.left - padding.right);
  // Offset down from the top of the plot: a higher temperature gives a smaller y.
  const yScale = (value: number) => {
    const range = yMax - yMin;
    return ((yMax - value) / range) * chartHeight;
  };

  const points = lastPoints.map((point, idx) => ({
    x: padding.left + xScale(idx),
    y: padding.top + yScale(point.value),
  }));

  const pathString = points.length > 0 ? `M ${points.map((p) => `${p.x} ${p.y}`).join(' L ')}` : '';

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        preserveAspectRatio="xMidYMid meet"
        style={{ maxHeight: '360px' }}
      >
        {/* Horizontal grid, with the temperature at each line */}
        {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
          const y = padding.top + pct * chartHeight;
          return (
            <g key={`gridline-${pct}`}>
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

        {/* Threshold bands, see the known-issue note above */}
        <rect
          x={padding.left}
          y={padding.top + yScale(alarmThreshold)}
          width={width - padding.left - padding.right}
          height={yScale(yMin) - yScale(alarmThreshold)}
          fill="#fca5a5"
          opacity="0.15"
        />
        <rect
          x={padding.left}
          y={padding.top + yScale(warningThreshold)}
          width={width - padding.left - padding.right}
          height={yScale(alarmThreshold) - yScale(warningThreshold)}
          fill="#fde047"
          opacity="0.15"
        />

        <line
          x1={padding.left}
          y1={padding.top + yScale(warningThreshold)}
          x2={width - padding.right}
          y2={padding.top + yScale(warningThreshold)}
          stroke="#f2a900"
          strokeWidth="1.5"
          strokeDasharray="7,5"
        />
        <line
          x1={padding.left}
          y1={padding.top + yScale(alarmThreshold)}
          x2={width - padding.right}
          y2={padding.top + yScale(alarmThreshold)}
          stroke="#d14124"
          strokeWidth="1.5"
          strokeDasharray="7,5"
        />

        {/* Series line */}
        <path
          d={pathString}
          stroke="var(--brand-blue)"
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Fill under the line: the line, then straight down to the baseline and back to the start */}
        <defs>
          <linearGradient id="tempGradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--brand-blue)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--brand-blue)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d={`${pathString} L ${width - padding.right} ${padding.top + chartHeight} L ${padding.left} ${padding.top + chartHeight} Z`}
          fill="url(#tempGradient)"
        />

        {/* Sample markers. Samples have no id, and their order does not change within a render, so index keys are safe. */}
        {points.map((point, idx) => (
          // eslint-disable-next-line react/no-array-index-key
          <circle key={`point-${idx}`} cx={point.x} cy={point.y} r="1.6" fill="var(--brand-blue)" opacity="0.5" />
        ))}

        {/* Time labels at the start, middle, and end of the plotted window */}
        {[0, 0.5, 1].map((pct) => {
          const x = padding.left + pct * (width - padding.left - padding.right);
          const pointIdx = Math.floor(pct * (lastPoints.length - 1));
          const point = lastPoints[pointIdx];
          const date = new Date(point.event_time_micros / 1000);
          return (
            <text key={`time-${pct}`} x={x} y={height - 5} fontSize="9" fill="#9ca3af" textAnchor="middle">
              {date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </text>
          );
        })}
      </svg>

      <div className="flex gap-4 mt-4 text-xs">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded" style={{ background: 'var(--brand-blue)' }} />
          <span className="text-muted-foreground">Temperature</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 border-2" style={{ borderColor: '#f2a900', background: '#fde047', opacity: 0.5 }} />
          <span className="text-muted-foreground">Warning ({warningThreshold}°F)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 border-2" style={{ borderColor: '#d14124', background: '#fca5a5', opacity: 0.5 }} />
          <span className="text-muted-foreground">Alarm ({alarmThreshold}°F)</span>
        </div>
      </div>
    </div>
  );
}
