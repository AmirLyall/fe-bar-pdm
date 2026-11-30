/**
 * AI maintenance recommendation for one asset, from GET /api/pdm/ai-recommendation/:assetId.
 *
 * The server asks an LLM for a short narrative. The urgency and the figures beside it are computed
 * by the server from ML scores and sensor readings, so only the paragraph is generated text.
 * The card says so, and asks for a check before anyone acts on it.
 *
 * "Create Work Order" does not post anything. It pre-fills the request form on the same page with
 * this text and urgency, then switches to the Work Orders tab for review.
 */
import { Card, CardContent, CardHeader, CardTitle, Button, Badge } from '@databricks/appkit-ui/react';
import { Zap, ClipboardList } from 'lucide-react';
import type { AIRecommendation } from '../types';

interface AIRecommendationCardProps {
  rec: AIRecommendation;
  onCreateWorkOrder: () => void;
}

export function AIRecommendationCard({ rec, onCreateWorkOrder }: AIRecommendationCardProps) {
  return (
    <Card className="border border-border">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Zap className="w-4 h-4" style={{ color: 'var(--status-mid)' }} />
          AI Maintenance Recommendation
        </CardTitle>
        <div className="text-xs text-muted-foreground mt-1">Model: {rec.model || 'Databricks Foundation Model'}</div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="p-4 bg-muted rounded-lg border">
          <div className="text-sm text-foreground">{rec.recommendation}</div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-muted-foreground font-medium">Urgency</div>
            <Badge variant="outline" className="mt-1">
              {rec.urgency}
            </Badge>
          </div>
          <div>
            <div className="text-muted-foreground font-medium">Failure Risk</div>
            <div className="mt-1 font-semibold">{rec.failure_probability}%</div>
          </div>
          <div>
            <div className="text-muted-foreground font-medium">Bearing Temp</div>
            <div className="mt-1 font-semibold">{rec.bearing_temperature}°F</div>
          </div>
          <div>
            <div className="text-muted-foreground font-medium">Temp ROC</div>
            <div className="mt-1 font-semibold">{rec.temperature_rate_of_change}°F/day</div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 pt-3 border-t">
          <div className="text-xs text-muted-foreground italic">
            AI-generated — verify before taking action | Generated: {new Date(rec.timestamp).toLocaleString()}
          </div>
          <Button size="sm" onClick={onCreateWorkOrder} className="gap-2 flex-none">
            <ClipboardList className="w-4 h-4" />
            Create Work Order
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
