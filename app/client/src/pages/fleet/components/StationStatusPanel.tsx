/**
 * Station status grid: one card per generation station, coloured by its worst asset.
 * Clicking a station opens the worklist filtered to that station (/assets?station=...).
 *
 * Data comes from GET /api/pdm/station-status, which the page loads and passes in.
 */
import { useNavigate } from 'react-router';
import { Card, CardContent, Skeleton, Badge } from '@databricks/appkit-ui/react';
import { ChevronRight } from 'lucide-react';
import { getStatusVariant, getStatusIcon } from '../../../lib/status';
import type { StationStatus } from '../types';

interface StationStatusPanelProps {
  stations: StationStatus[];
  loading: boolean;
}

export function StationStatusPanel({ stations, loading }: StationStatusPanelProps) {
  const navigate = useNavigate();

  return (
    <div>
      <h2 className="text-sm font-semibold text-muted-foreground mb-3 uppercase tracking-wide">
        Station Status (Worst First)
      </h2>
      <Card>
        <CardContent className="pt-6">
          {loading ? (
            // Placeholder rows have no identity, so positional keys are fine here.
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ) : stations.length === 0 ? (
            <p className="text-muted-foreground text-sm">No stations found</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {stations.map((station) => (
                <button
                  type="button"
                  key={station.station_id}
                  onClick={() => void navigate(`/assets?station=${encodeURIComponent(station.station_id)}`)}
                  className="text-left border rounded-lg p-4 hover:bg-muted/50 hover:border-primary/40 transition-colors cursor-pointer group"
                  title={`View ${station.station_id} assets`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm flex items-center gap-1">
                        {station.station_id}
                        <ChevronRight className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                      <div className="text-xs text-muted-foreground mt-2">
                        Risk: <span className="font-semibold">{station.max_risk_score}</span> • Assets:{' '}
                        <span className="font-semibold">{station.asset_count}</span>
                      </div>
                    </div>
                    <Badge variant={getStatusVariant(station.status)} className="gap-1 whitespace-nowrap">
                      {getStatusIcon(station.status)}
                      <span className="text-xs">{station.status}</span>
                    </Badge>
                  </div>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
