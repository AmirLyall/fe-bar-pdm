/** Row shape for the fleet-wide CMMS log. Shape mirrors GET /api/pdm/work-orders-all. */

export interface WorkOrder {
  wo_id: string;
  asset_id: string;
  asset_name: string;
  station_id: string;
  wo_type: string;
  open_date: string;
  close_date: string | null;
  labor_hours: number;
  cost: number;
  failure_code: string;
  description: string;
}

/** Columns the log can be sorted by. */
export type WorkOrderSortKey = 'date' | 'cost' | 'type';
