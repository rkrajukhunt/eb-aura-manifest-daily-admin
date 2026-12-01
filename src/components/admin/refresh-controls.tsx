'use client';

import { Button } from '@/components/ui/button';

/**
 * Turns the page's opt-in auto-refresh on or off. (Refresh now is the
 * header's Refresh button.)
 */
export function RefreshControls({
  enabled,
  setEnabled,
  seconds,
}: {
  enabled: boolean;
  setEnabled: (value: boolean) => void;
  seconds: number;
}) {
  return (
    <Button variant="ghost" size="sm" onClick={() => setEnabled(!enabled)}>
      {enabled ? `Auto-refresh · every ${seconds}s` : 'Auto-refresh off'}
    </Button>
  );
}
