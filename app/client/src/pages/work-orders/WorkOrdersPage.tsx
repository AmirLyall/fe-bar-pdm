import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, Badge, Skeleton, Button } from '@databricks/appkit-ui/react';
import { AlertTriangle, Search, CheckCircle, XCircle, CalendarClock, Play, Flag, UserCog, HardHat, ClipboardList } from 'lucide-react';

interface WorkOrder {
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

interface WorkOrderRequest {
  wo_req_id: number;
  asset_id: string;
  asset_name: string | null;
  station_id: string | null;
  priority: string;
  recommended_action: string | null;
  ai_recommendation: string | null;
  requested_by: string;
  status: string;
  reviewer: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
}

type Persona = 'engineer' | 'planner';

const WO_STATUS_VARIANT: Record<string, 'default' | 'destructive' | 'secondary' | 'outline'> = {
  Submitted: 'secondary',
  Approved: 'default',
  Rejected: 'destructive',
  Scheduled: 'outline',
  'In Progress': 'secondary',
  Completed: 'default',
};

const PRIORITY_VARIANT: Record<string, 'default' | 'destructive' | 'secondary' | 'outline'> = {
  critical: 'destructive',
  high: 'secondary',
  medium: 'outline',
  low: 'outline',
};

// Actions the Maintenance Planner can take from each status, in lifecycle order.
const NEXT_ACTIONS: Record<string, { label: string; status: string; icon: 'approve' | 'reject' | 'schedule' | 'start' | 'complete' }[]> = {
  Submitted: [
    { label: 'Approve', status: 'Approved', icon: 'approve' },
    { label: 'Reject', status: 'Rejected', icon: 'reject' },
  ],
  Approved: [{ label: 'Schedule', status: 'Scheduled', icon: 'schedule' }],
  Scheduled: [{ label: 'Start work', status: 'In Progress', icon: 'start' }],
  'In Progress': [{ label: 'Mark complete', status: 'Completed', icon: 'complete' }],
};

const getTypeVariant = (type: string): 'default' | 'destructive' | 'secondary' | 'outline' => {
  switch (type) {
    case 'Emergency': return 'destructive';
    case 'Corrective': return 'secondary';
    case 'PM': return 'default';
    default: return 'outline';
  }
};

const getStatusVariant = (closeDate: string | null): 'default' | 'destructive' | 'secondary' | 'outline' => {
  return closeDate ? 'default' : 'secondary';
};

export function WorkOrdersPage() {
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Review workflow
  const [requests, setRequests] = useState<WorkOrderRequest[]>([]);
  const [persona, setPersona] = useState<Persona>('planner');
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [actingId, setActingId] = useState<number | null>(null);

  const fetchRequests = async () => {
    try {
      const res = await fetch('/api/pdm/work-order-requests');
      if (res.ok) setRequests(await res.json());
    } catch {
      /* non-fatal */
    }
  };

  useEffect(() => {
    fetchRequests();
  }, []);

  const advance = async (req: WorkOrderRequest, status: string) => {
    try {
      setActingId(req.wo_req_id);
      const res = await fetch(`/api/pdm/work-order-requests/${req.wo_req_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          reviewer: 'Maintenance Planner',
          review_note: notes[req.wo_req_id] || undefined,
        }),
      });
      if (!res.ok) throw new Error('Failed to update request');
      await fetchRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update request');
    } finally {
      setActingId(null);
    }
  };

  const actionIcon = (icon: string) => {
    switch (icon) {
      case 'approve': return <CheckCircle className="w-4 h-4" />;
      case 'reject': return <XCircle className="w-4 h-4" />;
      case 'schedule': return <CalendarClock className="w-4 h-4" />;
      case 'start': return <Play className="w-4 h-4" />;
      case 'complete': return <Flag className="w-4 h-4" />;
      default: return null;
    }
  };

  const activeRequests = requests.filter((r) => r.status !== 'Completed' && r.status !== 'Rejected');
  const closedRequests = requests.filter((r) => r.status === 'Completed' || r.status === 'Rejected');
  const pendingReview = requests.filter((r) => r.status === 'Submitted').length;

  // Filters
  const [stationFilter, setStationFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'closed'>('all');
  const [searchText, setSearchText] = useState('');

  // Sorting
  const [sortBy, setSortBy] = useState<'date' | 'cost' | 'type'>('date');
  const [sortDesc, setSortDesc] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const res = await fetch('/api/pdm/work-orders-all');
        if (!res.ok) throw new Error('Failed to fetch work orders');
        const data = await res.json() as WorkOrder[];
        setWorkOrders(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load work orders');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  // Apply filters and sorting
  const filteredOrders = workOrders.filter((wo) => {
    if (stationFilter && wo.station_id !== stationFilter) return false;
    if (typeFilter && wo.wo_type !== typeFilter) return false;
    if (statusFilter === 'open' && wo.close_date !== null) return false;
    if (statusFilter === 'closed' && wo.close_date === null) return false;
    if (searchText && !wo.asset_name.toLowerCase().includes(searchText.toLowerCase()) &&
        !wo.description.toLowerCase().includes(searchText.toLowerCase())) {
      return false;
    }
    return true;
  });

  // Sort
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

  const stations = Array.from(new Set(workOrders.map((wo) => wo.station_id))).sort();
  const types = Array.from(new Set(workOrders.map((wo) => wo.wo_type))).sort();

  const handleSort = (col: 'date' | 'cost' | 'type') => {
    if (sortBy === col) {
      setSortDesc(!sortDesc);
    } else {
      setSortBy(col);
      setSortDesc(true);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Work Orders</h1>
        <p className="text-sm text-muted-foreground mt-1">Request, review, and track maintenance work across the fleet</p>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg px-4 py-3 text-destructive text-sm">
          {error}
        </div>
      )}

      {/* Review workflow */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <CardTitle className="text-base flex items-center gap-2">
              <ClipboardList className="w-4 h-4" style={{ color: 'var(--primary)' }} />
              Work Order Requests
              {pendingReview > 0 && (
                <Badge variant="secondary" className="ml-1">{pendingReview} awaiting review</Badge>
              )}
            </CardTitle>
            {/* Persona toggle */}
            <div className="flex items-center gap-1 rounded-md border border-border p-0.5">
              <button
                type="button"
                onClick={() => setPersona('engineer')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${persona === 'engineer' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                <HardHat className="w-3.5 h-3.5" /> Reliability Engineer
              </button>
              <button
                type="button"
                onClick={() => setPersona('planner')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${persona === 'planner' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                <UserCog className="w-3.5 h-3.5" /> Maintenance Planner
              </button>
            </div>
          </div>
          <div className="text-xs text-muted-foreground mt-1">
            {persona === 'planner'
              ? 'Review submitted requests, then advance them: Approve → Schedule → Start → Complete.'
              : 'Track the status of requests you submitted from an asset deep-dive. Reviewed by the Maintenance Planner.'}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {activeRequests.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">
              No active requests. Open an asset and use “Create Work Order” to start one.
            </p>
          ) : (
            activeRequests.map((r) => {
              const actions = NEXT_ACTIONS[r.status] || [];
              return (
                <div key={r.wo_req_id} className="border rounded-lg p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-sm flex items-center gap-2 flex-wrap">
                        WO-{r.wo_req_id}
                        <Badge variant={PRIORITY_VARIANT[r.priority] || 'outline'} className="capitalize">{r.priority}</Badge>
                        <span className="text-muted-foreground font-normal">{r.asset_name || r.asset_id}{r.station_id ? ` • ${r.station_id}` : ''}</span>
                      </div>
                      {r.recommended_action && (
                        <div className="text-xs text-muted-foreground mt-1 line-clamp-3">{r.recommended_action}</div>
                      )}
                      {r.review_note && (
                        <div className="text-xs mt-1"><span className="text-muted-foreground">Reviewer note: </span>{r.review_note}</div>
                      )}
                      <div className="text-xs text-muted-foreground mt-2 flex flex-wrap gap-4">
                        <div>By: {r.requested_by}</div>
                        <div>Opened: {new Date(r.created_at).toLocaleDateString()}</div>
                        {r.reviewer && <div>Reviewer: {r.reviewer}</div>}
                      </div>
                    </div>
                    <Badge variant={WO_STATUS_VARIANT[r.status] || 'outline'} className="flex-none">{r.status}</Badge>
                  </div>

                  {persona === 'planner' && actions.length > 0 && (
                    <div className="mt-3 pt-3 border-t space-y-2">
                      {r.status === 'Submitted' && (
                        <input
                          type="text"
                          placeholder="Reviewer note (optional)..."
                          value={notes[r.wo_req_id] || ''}
                          onChange={(e) => setNotes((n) => ({ ...n, [r.wo_req_id]: e.target.value }))}
                          className="w-full px-3 py-1.5 text-xs border border-border rounded-md bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                      )}
                      <div className="flex flex-wrap gap-2">
                        {actions.map((a) => (
                          <Button
                            key={a.status}
                            size="sm"
                            variant={a.icon === 'reject' ? 'outline' : 'default'}
                            disabled={actingId === r.wo_req_id}
                            onClick={() => advance(r, a.status)}
                            className="gap-1.5"
                          >
                            {actionIcon(a.icon)}
                            {a.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {closedRequests.length > 0 && (
            <div className="pt-2">
              <div className="text-xs font-semibold text-muted-foreground mb-2">Closed requests</div>
              <div className="space-y-1.5">
                {closedRequests.map((r) => (
                  <div key={r.wo_req_id} className="flex items-center justify-between gap-3 text-xs border rounded px-3 py-2">
                    <span className="truncate">WO-{r.wo_req_id} • {r.asset_name || r.asset_id}</span>
                    <Badge variant={WO_STATUS_VARIANT[r.status] || 'outline'} className="flex-none">{r.status}</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Logged (historical) work orders */}
      <div>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Logged Work Orders (History)</h2>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            {/* Search */}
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

            {/* Station filter */}
            <select
              value={stationFilter}
              onChange={(e) => setStationFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-border rounded-md bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">All Stations</option>
              {stations.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            {/* Type filter */}
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-border rounded-md bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">All Types</option>
              {types.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>

            {/* Status filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'open' | 'closed')}
              className="px-3 py-2 text-sm border border-border rounded-md bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="all">All Status</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
            </select>

            {/* Count */}
            <div className="flex items-center justify-center text-sm text-muted-foreground font-medium">
              {sortedOrders.length} orders
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="pt-6">
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : sortedOrders.length === 0 ? (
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
                      onClick={() => handleSort('date')}
                    >
                      Open Date {sortBy === 'date' && (sortDesc ? '↓' : '↑')}
                    </th>
                    <th className="pb-3 text-left px-0 py-2">Asset</th>
                    <th className="pb-3 text-left px-0 py-2">Station</th>
                    <th
                      className="pb-3 text-center px-0 py-2 cursor-pointer hover:text-foreground"
                      onClick={() => handleSort('type')}
                    >
                      Type {sortBy === 'type' && (sortDesc ? '↓' : '↑')}
                    </th>
                    <th className="pb-3 text-left px-0 py-2">Failure Code</th>
                    <th className="pb-3 text-center px-0 py-2">Status</th>
                    <th
                      className="pb-3 text-right px-0 py-2 cursor-pointer hover:text-foreground"
                      onClick={() => handleSort('cost')}
                    >
                      Cost {sortBy === 'cost' && (sortDesc ? '↓' : '↑')}
                    </th>
                    <th className="pb-3 text-right px-0 py-2">Labor (h)</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedOrders.map((wo) => (
                    <tr key={wo.wo_id} className="border-b hover:bg-muted/50 transition-colors">
                      <td className="py-3 text-foreground">
                        {new Date(wo.open_date).toLocaleDateString()}
                      </td>
                      <td className="py-3 font-medium text-foreground">{wo.asset_name}</td>
                      <td className="py-3 text-muted-foreground">{wo.station_id}</td>
                      <td className="py-3 text-center">
                        <Badge variant={getTypeVariant(wo.wo_type)} className="text-xs">
                          {wo.wo_type}
                        </Badge>
                      </td>
                      <td className="py-3 text-muted-foreground text-xs">{wo.failure_code || '—'}</td>
                      <td className="py-3 text-center">
                        <Badge
                          variant={getStatusVariant(wo.close_date)}
                          className="text-xs gap-1"
                        >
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
    </div>
  );
}
