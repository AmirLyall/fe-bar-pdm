/**
 * Fleet work-order log table: one row per logged order, with loading and empty states.
 * The rows arrive already filtered and sorted from WorkOrderLog. This component only renders them.
 *
 * Open Date, Type, and Cost headers are sortable. Clicking the active header flips the direction.
 */
import { Card, CardContent, Skeleton, Badge } from '@databricks/appkit-ui/react';
import { AlertTriangle } from 'lucide-react';
import type { BadgeVariant } from '../../../lib/status';
import type { WorkOrder, WorkOrderSortKey } from '../types';

interface WorkOrderTableProps {
  orders: WorkOrder[];
  loading: boolean;
  sortBy: WorkOrderSortKey;
  sortDesc: boolean;
  onSort: (col: WorkOrderSortKey) => void;
}

// Badge colour for the work-order type. Emergency is the most urgent and PM (planned maintenance) the least.
const getTypeVariant = (type: string): BadgeVariant => {
  switch (type) {
    case 'Emergency':
      return 'destructive';
    case 'Corrective':
      return 'secondary';
    case 'PM':
      return 'default';
    default:
      return 'outline';
  }
};

// Closed orders are the solid badge, open ones the muted one.
const getClosedVariant = (closeDate: string | null): BadgeVariant => (closeDate ? 'default' : 'secondary');

export function WorkOrderTable({ orders, loading, sortBy, sortDesc, onSort }: WorkOrderTableProps) {
  const arrow = (col: WorkOrderSortKey) => (sortBy === col ? (sortDesc ? '↓' : '↑') : '');

  return (
    <Card>
      <CardContent className="pt-6">
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              // Placeholder rows have no identity, so positional keys are fine here.
              // eslint-disable-next-line react/no-array-index-key
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <AlertTriangle className="w-8 h-8 mx-auto mb-3 opacity-50" />
            <p className="text-sm">No work orders found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground text-xs font-semibold">
                  <th
                    className="pb-3 text-left px-0 py-2 cursor-pointer hover:text-foreground"
                    onClick={() => onSort('date')}
                  >
                    Open Date {arrow('date')}
                  </th>
                  <th className="pb-3 text-left px-0 py-2">Asset</th>
                  <th className="pb-3 text-left px-0 py-2">Station</th>
                  <th
                    className="pb-3 text-center px-0 py-2 cursor-pointer hover:text-foreground"
                    onClick={() => onSort('type')}
                  >
                    Type {arrow('type')}
                  </th>
                  <th className="pb-3 text-left px-0 py-2">Failure Code</th>
                  <th className="pb-3 text-center px-0 py-2">Status</th>
                  <th
                    className="pb-3 text-right px-0 py-2 cursor-pointer hover:text-foreground"
                    onClick={() => onSort('cost')}
                  >
                    Cost {arrow('cost')}
                  </th>
                  <th className="pb-3 text-right px-0 py-2">Labor (h)</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((wo) => (
                  <tr key={wo.wo_id} className="border-b hover:bg-muted/50 transition-colors">
                    <td className="py-3 text-foreground">{new Date(wo.open_date).toLocaleDateString()}</td>
                    <td className="py-3 font-medium text-foreground">{wo.asset_name}</td>
                    <td className="py-3 text-muted-foreground">{wo.station_id}</td>
                    <td className="py-3 text-center">
                      <Badge variant={getTypeVariant(wo.wo_type)} className="text-xs">
                        {wo.wo_type}
                      </Badge>
                    </td>
                    <td className="py-3 text-muted-foreground text-xs">{wo.failure_code || '—'}</td>
                    <td className="py-3 text-center">
                      <Badge variant={getClosedVariant(wo.close_date)} className="text-xs gap-1">
                        {wo.close_date ? 'Closed' : 'Open'}
                      </Badge>
                    </td>
                    <td className="py-3 text-right font-semibold">${wo.cost.toLocaleString()}</td>
                    <td className="py-3 text-right">{wo.labor_hours.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
