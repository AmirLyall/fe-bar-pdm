/**
 * One active work-order request in the review queue. Shows the request, and for the Maintenance
 * Planner, its next-step buttons and a reviewer note field while the request is Submitted.
 */
import type { ReactNode } from 'react';
import { Badge, Button } from '@databricks/appkit-ui/react';
import { CheckCircle, XCircle, CalendarClock, Play, Flag } from 'lucide-react';
import { WO_STATUS_VARIANT, type BadgeVariant } from '../../../lib/status';
import type { WorkOrderRequest } from '../../../lib/types';

type ActionIcon = 'approve' | 'reject' | 'schedule' | 'start' | 'complete';

const PRIORITY_VARIANT: Record<string, BadgeVariant> = {
  critical: 'destructive',
  high: 'secondary',
  medium: 'outline',
  low: 'outline',
};

// Next steps the planner can take from each status, in lifecycle order.
const NEXT_ACTIONS: Record<string, { label: string; status: string; icon: ActionIcon }[]> = {
  Submitted: [
    { label: 'Approve', status: 'Approved', icon: 'approve' },
    { label: 'Reject', status: 'Rejected', icon: 'reject' },
  ],
  Approved: [{ label: 'Schedule', status: 'Scheduled', icon: 'schedule' }],
  Scheduled: [{ label: 'Start work', status: 'In Progress', icon: 'start' }],
  'In Progress': [{ label: 'Mark complete', status: 'Completed', icon: 'complete' }],
};

const ACTION_ICON: Record<ActionIcon, ReactNode> = {
  approve: <CheckCircle className="w-4 h-4" />,
  reject: <XCircle className="w-4 h-4" />,
  schedule: <CalendarClock className="w-4 h-4" />,
  start: <Play className="w-4 h-4" />,
  complete: <Flag className="w-4 h-4" />,
};

interface RequestCardProps {
  request: WorkOrderRequest;
  isPlanner: boolean;
  note: string;
  onNoteChange: (note: string) => void;
  /** True while this request's status change is in flight. Disables its buttons. */
  acting: boolean;
  onAdvance: (status: string) => void;
}

export function RequestCard({ request: r, isPlanner, note, onNoteChange, acting, onAdvance }: RequestCardProps) {
  const actions = NEXT_ACTIONS[r.status] || [];

  return (
    <div className="border rounded-lg p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-sm flex items-center gap-2 flex-wrap">
            WO-{r.wo_req_id}
            <Badge variant={PRIORITY_VARIANT[r.priority] || 'outline'} className="capitalize">
              {r.priority}
            </Badge>
            <span className="text-muted-foreground font-normal">
              {r.asset_name || r.asset_id}
              {r.station_id ? ` • ${r.station_id}` : ''}
            </span>
          </div>
          {r.recommended_action && (
            <div className="text-xs text-muted-foreground mt-1 line-clamp-3">{r.recommended_action}</div>
          )}
          {r.review_note && (
            <div className="text-xs mt-1">
              <span className="text-muted-foreground">Reviewer note: </span>
              {r.review_note}
            </div>
          )}
          <div className="text-xs text-muted-foreground mt-2 flex flex-wrap gap-4">
            <div>By: {r.requested_by}</div>
            <div>Opened: {new Date(r.created_at).toLocaleDateString()}</div>
            {r.reviewer && <div>Reviewer: {r.reviewer}</div>}
          </div>
        </div>
        <Badge variant={WO_STATUS_VARIANT[r.status] || 'outline'} className="flex-none">
          {r.status}
        </Badge>
      </div>

      {isPlanner && actions.length > 0 && (
        <div className="mt-3 pt-3 border-t space-y-2">
          {r.status === 'Submitted' && (
            <input
              type="text"
              placeholder="Reviewer note (optional)..."
              value={note}
              onChange={(e) => onNoteChange(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-border rounded-md bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          )}
          <div className="flex flex-wrap gap-2">
            {actions.map((a) => (
              <Button
                key={a.status}
                size="sm"
                variant={a.icon === 'reject' ? 'outline' : 'default'}
                disabled={acting}
                onClick={() => onAdvance(a.status)}
                className="gap-1.5"
              >
                {ACTION_ICON[a.icon]}
                {a.label}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
