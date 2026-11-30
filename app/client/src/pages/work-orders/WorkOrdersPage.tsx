/**
 * Work Orders: the Maintenance Planner's review queue for requests raised from asset pages,
 * above the historical CMMS log across the fleet. Route: /work-orders.
 *
 * The two halves load their own data. Errors from either show in the banner at the top.
 *
 * API routes: see RequestWorkflow (requests) and WorkOrderLog (history).
 */
import { useState } from 'react';
import { RequestWorkflow } from './components/RequestWorkflow';
import { WorkOrderLog } from './components/WorkOrderLog';

export function WorkOrdersPage() {
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Work Orders</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Request, review, and track maintenance work across the fleet
        </p>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg px-4 py-3 text-destructive text-sm">
          {error}
        </div>
      )}

      <RequestWorkflow onError={setError} />

      <div>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          Logged Work Orders (History)
        </h2>
      </div>

      <WorkOrderLog onError={setError} />
    </div>
  );
}
