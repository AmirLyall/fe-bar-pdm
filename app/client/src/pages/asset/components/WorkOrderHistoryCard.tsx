/**
 * Logged work-order history for one asset, from the CMMS fact table (pdm_fact_work_order).
 * These are historical records, so they are not editable here. An order with no close date is shown as OPEN.
 */
import { Card, CardContent, CardHeader, CardTitle, Badge } from '@databricks/appkit-ui/react';
import type { WorkOrder } from '../types';

interface WorkOrderHistoryCardProps {
  workOrders: WorkOrder[];
}

export function WorkOrderHistoryCard({ workOrders }: WorkOrderHistoryCardProps) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Work Order History</CardTitle>
      </CardHeader>
      <CardContent>
        {workOrders.length === 0 ? (
          <p className="text-muted-foreground text-sm">No work orders for this asset</p>
        ) : (
          <div className="space-y-3">
            {workOrders.map((wo) => (
              <div key={wo.wo_id} className="border rounded-lg p-3 hover:bg-muted/50 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm">
                      {wo.wo_type} • <span className="text-muted-foreground">{wo.failure_code}</span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">{wo.description}</div>
                  </div>
                  {wo.close_date === null && (
                    <Badge variant="destructive" className="flex-none">
                      OPEN
                    </Badge>
                  )}
                </div>
                <div className="text-xs text-muted-foreground mt-2 flex flex-wrap gap-4">
                  <div>Open: {new Date(wo.open_date).toLocaleDateString()}</div>
                  {wo.close_date && <div>Closed: {new Date(wo.close_date).toLocaleDateString()}</div>}
                  {wo.labor_hours != null && <div>Labor: {wo.labor_hours}h</div>}
                  {wo.cost != null && <div>Cost: ${wo.cost.toLocaleString()}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
