/**
 * Colour key for the status badges used across the console.
 *
 * The risk bands here (≥70, 45–69, 25–44, <25) are the status thresholds on pdm_gold_asset_health.
 * Keep this list in step with them if the thresholds change.
 */
import { Card, CardContent } from '@databricks/appkit-ui/react';

const STATUSES = [
  { label: 'Needs attention', desc: 'Risk ≥70', color: 'var(--status-hi)' },
  { label: 'Warning', desc: 'Risk 45–69', color: 'var(--status-mid)' },
  { label: 'Monitor', desc: 'Risk 25–44', color: 'var(--status-lo)' },
  { label: 'Healthy', desc: 'Risk <25', color: 'var(--status-ok)' },
];

export function StatusLegend() {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {STATUSES.map((s) => (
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
