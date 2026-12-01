'use client';

import { RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useRefreshData } from '@/hooks/use-refresh-data';
import { cn } from '@/lib/utils';

/** Header Refresh: re-reads the open page's data from the database. */
export function RefreshDataButton() {
  const { refresh, refreshing } = useRefreshData();
  return (
    <Button
      variant="outline"
      size="sm"
      className="ml-auto"
      onClick={() => void refresh()}
      disabled={refreshing}
      title="Pages show saved data. Refresh reads this page from the database."
    >
      <RefreshCw className={cn(refreshing && 'animate-spin')} />
      {refreshing ? 'Refreshing…' : 'Refresh'}
    </Button>
  );
}
