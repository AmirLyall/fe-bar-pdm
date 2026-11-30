/**
 * Work-order requests raised for this asset from the console (pdm_app.work_order_requests).
 * These are not the CMMS history above. Status moves as the Maintenance Planner acts on each
 * request on the fleet Work Orders page.
 */
import { Card, CardContent, CardHeader, CardTitle, Badge } from '@databricks/appkit-ui/react';
import { ClipboardList } from 'lucide-react';
import { WO_STATUS_VARIANT } from '../../../lib/status';
import type { WorkOrderRequest } from '../../../lib/types';

interface WorkOrderRequestsCardProps {
  requests: WorkOrderRequest[];
}

export function WorkOrderRequestsCard({ requests }: WorkOrderRequestsCardProps) {
  return (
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
                      <Badge variant="outline" className="capitalize">
                        {r.priority}
                      </Badge>
                    </div>
                    {r.recommended_action && (
                      <div className="text-xs text-muted-foreground mt-1 line-clamp-2">{r.recommended_action}</div>
                    )}
                    {r.review_note && (
                      <div className="text-xs mt-1">
                        <span className="text-muted-foreground">Reviewer note: </span>
                        {r.review_note}
                      </div>
                    )}
                  </div>
                  <Badge variant={WO_STATUS_VARIANT[r.status] || 'outline'} className="flex-none">
                    {r.status}
                  </Badge>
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
  );
}
