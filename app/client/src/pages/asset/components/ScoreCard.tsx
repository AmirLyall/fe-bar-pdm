/**
 * Score tile for the asset overview: health, risk, or criticality, coloured by where the score sits.
 *
 * The three scores are read in different directions, so each has its own colour bands.
 * These bands (30/50/70) are separate from the asset status thresholds (25/45/70) on the fleet legend.
 */
import type { LucideIcon } from 'lucide-react';
import { Card, CardContent, Tooltip, TooltipTrigger, TooltipContent } from '@databricks/appkit-ui/react';
import { Info } from 'lucide-react';

type ScoreType = 'health' | 'risk' | 'criticality';

const SCORE_DEFINITIONS: Record<ScoreType, string> = {
  health:
    'Health Score (0–100): composite condition index from sensor trends, ML predictions, and work-order history. Higher is healthier — the inverse of risk.',
  risk: 'Risk Score (0–100): likelihood and impact of failure in the near term. Higher means more urgent. Drives the asset status thresholds (Healthy / Monitor / Warning / Needs attention).',
  criticality:
    'Criticality (0–100): how consequential this asset is to operations if it fails — redundancy, safety, and generation impact. Independent of current condition.',
};

/**
 * Colour for a 0–100 score.
 *   health:      high is good (green), low is bad (red)
 *   risk:        low is good (green), high is bad (red)
 *   criticality: high means consequential, so it is drawn in the alarm colours. It says nothing about condition.
 */
function getScoreColor(score: number, type: ScoreType): string {
  switch (type) {
    case 'health':
      if (score >= 70) return 'var(--status-ok)';
      if (score >= 50) return 'var(--status-lo)';
      if (score >= 30) return 'var(--status-mid)';
      return 'var(--status-hi)';
    case 'risk':
      if (score <= 30) return 'var(--status-ok)';
      if (score <= 50) return 'var(--status-lo)';
      if (score <= 70) return 'var(--status-mid)';
      return 'var(--status-hi)';
    case 'criticality':
      if (score >= 70) return 'var(--status-hi)';
      if (score >= 50) return 'var(--status-mid)';
      if (score >= 30) return 'var(--status-lo)';
      return 'var(--status-ok)';
  }
}

interface ScoreCardProps {
  label: string;
  value: number;
  type: ScoreType;
  icon: LucideIcon;
}

export function ScoreCard({ label, value, type, icon: Icon }: ScoreCardProps) {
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
                  <button
                    type="button"
                    aria-label={`${label} definition`}
                    className="inline-flex text-muted-foreground/70 hover:text-foreground"
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs text-xs leading-relaxed">{SCORE_DEFINITIONS[type]}</TooltipContent>
              </Tooltip>
            </div>
            <div className="text-4xl font-bold mt-2" style={{ color }}>
              {value}
            </div>
          </div>
          <div className="flex-none p-2 rounded-md" style={{ background: `${color}15` }}>
            <Icon className="w-5 h-5" style={{ color }} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
