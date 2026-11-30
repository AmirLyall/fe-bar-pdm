/**
 * Form for a Reliability Engineer to request maintenance on this asset. Submitting posts to
 * POST /api/pdm/work-order-requests, and the request then waits for planner review.
 *
 * The form is controlled by the page. The AI recommendation card fills in the priority and note
 * from another tab, so the state cannot live in this component.
 */
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  Textarea,
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from '@databricks/appkit-ui/react';
import { ClipboardList } from 'lucide-react';

interface CreateWorkOrderCardProps {
  priority: string;
  onPriorityChange: (priority: string) => void;
  note: string;
  onNoteChange: (note: string) => void;
  submitting: boolean;
  onSubmit: () => void;
}

export function CreateWorkOrderCard({
  priority,
  onPriorityChange,
  note,
  onNoteChange,
  submitting,
  onSubmit,
}: CreateWorkOrderCardProps) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Create Work Order</CardTitle>
        <div className="text-xs text-muted-foreground mt-1">
          Submits a request for review. Prefilled from the AI recommendation when started from the Overview tab.
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label className="text-xs text-muted-foreground font-medium">Priority</label>
              <Select value={priority} onValueChange={onPriorityChange}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Priority" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground font-medium">Recommended action / notes</label>
            <Textarea
              placeholder="Describe the recommended maintenance action..."
              value={note}
              onChange={(e) => onNoteChange(e.target.value)}
              rows={3}
              className="mt-1"
            />
          </div>
          <Button onClick={onSubmit} disabled={submitting} className="w-full gap-2">
            <ClipboardList className="w-4 h-4" />
            {submitting ? 'Submitting...' : 'Submit for Review'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
