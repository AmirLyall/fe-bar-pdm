/**
 * Work-order request queue: requests raised from asset pages, with the Maintenance Planner's
 * review actions. Each status has one or two next steps, in this order:
 *
 *   Submitted -> Approved | Rejected -> Scheduled -> In Progress -> Completed
 *
 * The persona toggle switches between the two roles this queue serves. The planner sees the
 * action buttons. The engineer sees the same queue without them. The toggle is a demo control,
 * not access control: the server does not check who is calling PATCH, so the buttons are hidden
 * in the UI only.
 *
 * API routes
 *   GET   /api/pdm/work-order-requests        all requests (loaded once on mount)
 *   PATCH /api/pdm/work-order-requests/:id    advance a request to its next status
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle, Badge } from '@databricks/appkit-ui/react';
import { UserCog, HardHat, ClipboardList } from 'lucide-react';
import { RequestCard } from './RequestCard';
import { WO_STATUS_VARIANT } from '../../../lib/status';
import type { WorkOrderRequest } from '../../../lib/types';

type Persona = 'engineer' | 'planner';

interface RequestWorkflowProps {
  onError: (message: string) => void;
}

export function RequestWorkflow({ onError }: RequestWorkflowProps) {
  const [requests, setRequests] = useState<WorkOrderRequest[]>([]);
  const [persona, setPersona] = useState<Persona>('planner');
  // Reviewer note per request, typed before a status change. Keyed by request id.
  const [notes, setNotes] = useState<Record<number, string>>({});
  // Only one request is being advanced at a time. Its buttons are disabled while the PATCH is in flight.
  const [actingId, setActingId] = useState<number | null>(null);

  const fetchRequests = async () => {
    try {
      const res = await fetch('/api/pdm/work-order-requests');
      if (res.ok) setRequests((await res.json()) as WorkOrderRequest[]);
    } catch {
      /* non-fatal: the queue stays empty and the log below still loads */
    }
  };

  useEffect(() => {
    void fetchRequests();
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
      onError(err instanceof Error ? err.message : 'Failed to update request');
    } finally {
      setActingId(null);
    }
  };

  // Completed and Rejected requests drop into a compact list below the active ones.
  const activeRequests = requests.filter((r) => r.status !== 'Completed' && r.status !== 'Rejected');
  const closedRequests = requests.filter((r) => r.status === 'Completed' || r.status === 'Rejected');
  const pendingReview = requests.filter((r) => r.status === 'Submitted').length;

  const personaButton = (value: Persona, label: string, icon: ReactNode) => (
    <button
      type="button"
      onClick={() => setPersona(value)}
      className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${persona === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
    >
      {icon} {label}
    </button>
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <CardTitle className="text-base flex items-center gap-2">
            <ClipboardList className="w-4 h-4" style={{ color: 'var(--primary)' }} />
            Work Order Requests
            {pendingReview > 0 && (
              <Badge variant="secondary" className="ml-1">
                {pendingReview} awaiting review
              </Badge>
            )}
          </CardTitle>
          <div className="flex items-center gap-1 rounded-md border border-border p-0.5">
            {personaButton('engineer', 'Reliability Engineer', <HardHat className="w-3.5 h-3.5" />)}
            {personaButton('planner', 'Maintenance Planner', <UserCog className="w-3.5 h-3.5" />)}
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
          activeRequests.map((r) => (
            <RequestCard
              key={r.wo_req_id}
              request={r}
              isPlanner={persona === 'planner'}
              note={notes[r.wo_req_id] || ''}
              onNoteChange={(value) => setNotes((n) => ({ ...n, [r.wo_req_id]: value }))}
              acting={actingId === r.wo_req_id}
              onAdvance={(status) => void advance(r, status)}
            />
          ))
        )}

        {closedRequests.length > 0 && (
          <div className="pt-2">
            <div className="text-xs font-semibold text-muted-foreground mb-2">Closed requests</div>
            <div className="space-y-1.5">
              {closedRequests.map((r) => (
                <div
                  key={r.wo_req_id}
                  className="flex items-center justify-between gap-3 text-xs border rounded px-3 py-2"
                >
                  <span className="truncate">
                    WO-{r.wo_req_id} • {r.asset_name || r.asset_id}
                  </span>
                  <Badge variant={WO_STATUS_VARIANT[r.status] || 'outline'} className="flex-none">
                    {r.status}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
