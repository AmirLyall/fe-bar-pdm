/**
 * Headline KPI tile for the fleet overview: a coloured value, its label, and a hover
 * definition so operators can check what the number counts.
 */
import type { ReactNode } from 'react';
import { Card, CardContent, Tooltip, TooltipTrigger, TooltipContent } from '@databricks/appkit-ui/react';
import { Info } from 'lucide-react';

// Definitions are keyed by label. A label without an entry renders without the info icon.
const KPI_DEFINITIONS: Record<string, string> = {
  'Assets Needing Attention':
    'Count of assets with a Risk Score ≥ 70 — the highest-urgency tier requiring immediate review.',
  'Open Emergency WOs':
    'Open emergency (breakdown) work orders across the fleet. A leading indicator of unplanned downtime.',
  'Fleet Avg Health': 'Average Health Score across all monitored assets (0–100). Higher is healthier.',
  'Assets Monitored': 'Assets with live sensor coverage feeding the condition model.',
};

interface KpiCardProps {
  label: string;
  value: number;
  icon: ReactNode;
  accentColor: string;
}

export function KpiCard({ label, value, icon, accentColor }: KpiCardProps) {
  const def = KPI_DEFINITIONS[label];
  return (
    <Card className="overflow-hidden">
      <div className="h-1 w-full" style={{ background: accentColor }} />
      <CardContent className="pt-5 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <div className="text-3xl font-bold" style={{ color: accentColor }}>
              {value}
            </div>
            <div className="text-xs text-muted-foreground mt-2 font-medium flex items-center gap-1.5">
              {label}
              {def && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={`${label} definition`}
                      className="inline-flex text-muted-foreground/70 hover:text-foreground"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs text-xs leading-relaxed">{def}</TooltipContent>
                </Tooltip>
              )}
            </div>
          </div>
          <div className="flex-none p-2 rounded-md" style={{ background: `${accentColor}15` }}>
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
