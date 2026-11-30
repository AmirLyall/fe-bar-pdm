/**
 * Logged work orders (history): the CMMS fact table across the fleet, most recent 500 rows.
 * Search, station, type, and open/closed filters, plus sortable columns. Filtering and sorting
 * run client-side over the one response, so changing a filter never hits the server.
 *
 * API route: GET /api/pdm/work-orders-all
 */
import { useEffect, useState } from 'react';
import { Card, CardContent } from '@databricks/appkit-ui/react';
import { Search } from 'lucide-react';
import { WorkOrderTable } from './WorkOrderTable';
import type { WorkOrder, WorkOrderSortKey } from '../types';

interface WorkOrderLogProps {
  onError: (message: string) => void;
}

export function WorkOrderLog({ onError }: WorkOrderLogProps) {
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(true);

  const [stationFilter, setStationFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'closed'>('all');
  const [searchText, setSearchText] = useState('');

  const [sortBy, setSortBy] = useState<WorkOrderSortKey>('date');
  const [sortDesc, setSortDesc] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const res = await fetch('/api/pdm/work-orders-all');
        if (!res.ok) throw new Error('Failed to fetch work orders');
        setWorkOrders((await res.json()) as WorkOrder[]);
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Failed to load work orders');
      } finally {
        setLoading(false);
      }
    };
    void fetchData();
  }, [onError]);

  // A row must pass every filter that is set.
  const filteredOrders = workOrders.filter((wo) => {
    if (stationFilter && wo.station_id !== stationFilter) return false;
    if (typeFilter && wo.wo_type !== typeFilter) return false;
    if (statusFilter === 'open' && wo.close_date !== null) return false;
    if (statusFilter === 'closed' && wo.close_date === null) return false;
    if (
      searchText &&
      !wo.asset_name.toLowerCase().includes(searchText.toLowerCase()) &&
      !wo.description.toLowerCase().includes(searchText.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  // Dates sort by epoch milliseconds, cost numerically, and type as text. Ties keep the server order.
  const sortedOrders = [...filteredOrders].sort((a, b) => {
    let aVal: string | number;
    let bVal: string | number;

    if (sortBy === 'date') {
      aVal = new Date(a.open_date).getTime();
      bVal = new Date(b.open_date).getTime();
    } else if (sortBy === 'cost') {
      aVal = a.cost;
      bVal = b.cost;
    } else {
      aVal = a.wo_type;
      bVal = b.wo_type;
    }

    if (aVal < bVal) return sortDesc ? 1 : -1;
    if (aVal > bVal) return sortDesc ? -1 : 1;
    return 0;
  });

  // Filter options come from the full response, so an option stays visible while another filter is active.
  const stations = Array.from(new Set(workOrders.map((wo) => wo.station_id))).sort();
  const types = Array.from(new Set(workOrders.map((wo) => wo.wo_type))).sort();

  const handleSort = (col: WorkOrderSortKey) => {
    if (sortBy === col) {
      setSortDesc(!sortDesc);
    } else {
      setSortBy(col);
      setSortDesc(true);
    }
  };

  return (
    <>
      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search asset or description..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-border rounded-md bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <select
              value={stationFilter}
              onChange={(e) => setStationFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-border rounded-md bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">All Stations</option>
              {stations.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-border rounded-md bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">All Types</option>
              {types.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'open' | 'closed')}
              className="px-3 py-2 text-sm border border-border rounded-md bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="all">All Status</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
            </select>

            <div className="flex items-center justify-center text-sm text-muted-foreground font-medium">
              {sortedOrders.length} orders
            </div>
          </div>
        </CardContent>
      </Card>

      <WorkOrderTable orders={sortedOrders} loading={loading} sortBy={sortBy} sortDesc={sortDesc} onSort={handleSort} />
    </>
  );
}
