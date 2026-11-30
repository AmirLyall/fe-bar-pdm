/**
 * Status presentation shared by the fleet, asset, and work-order screens.
 *
 * Asset status strings come from the `status` column of pdm_gold_asset_health. Each status
 * maps to the same badge colour and icon wherever it appears, so the mapping lives here.
 */
import { AlertTriangle, AlertCircle, CheckCircle } from 'lucide-react';

export type BadgeVariant = 'default' | 'destructive' | 'secondary' | 'outline';

/** Badge colour for an asset status. Unknown statuses fall back to outline. */
export function getStatusVariant(status: string): BadgeVariant {
  switch (status) {
    case 'Needs attention':
      return 'destructive';
    case 'Warning':
      return 'secondary';
    case 'Monitor':
      return 'outline';
    case 'Healthy':
      return 'default';
    default:
      return 'outline';
  }
}

/** Small status icon for the fleet and worklist badges. Unknown statuses get the healthy check. */
export function getStatusIcon(status: string) {
  switch (status) {
    case 'Needs attention':
      return <AlertTriangle className="w-3 h-3" />;
    case 'Warning':
      return <AlertCircle className="w-3 h-3" />;
    default:
      return <CheckCircle className="w-3 h-3" />;
  }
}

/** Badge colour for a work-order request status, in lifecycle order. */
export const WO_STATUS_VARIANT: Record<string, BadgeVariant> = {
  Submitted: 'secondary',
  Approved: 'default',
  Rejected: 'destructive',
  Scheduled: 'outline',
  'In Progress': 'secondary',
  Completed: 'default',
};
