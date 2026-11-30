'use client';

import { RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Refresh now, and pause/resume the automatic refresh. */
export function RefreshControls({
  refresh,
  refreshing,
  enabled,
  setEnabled,
  seconds,
}: {
  refresh: () => void;
  refreshing: boolean;
  enabled: boolean;
  setEnabled: (value: boolean) => void;
  seconds: number;
}) {
  return (
    <div className="flex items-center gap-2">
      <Button variant="ghost" size="sm" onClick={() => setEnabled(!enabled)}>
        {enabled ? `Auto-refresh · ${seconds}s` : 'Auto-refresh off'}
      </Button>
      <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing}>
        <RefreshCw className={cn(refreshing && 'animate-spin')} />
        Refresh
      </Button>
    </div>
  );
}
