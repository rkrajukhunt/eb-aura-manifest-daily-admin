'use client';

import { AlertTriangle } from 'lucide-react';

import { Button } from '@/components/ui/button';

/** A page that threw while rendering on the server. */
export default function DashboardError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div role="alert" className="flex max-w-md flex-col items-center gap-3 text-center">
        <AlertTriangle className="size-6 text-destructive" aria-hidden />
        <p className="font-medium">This page could not be loaded</p>
        <p className="text-sm text-muted-foreground">
          The database may be slow or unreachable. Details are in the server log.
        </p>
        <Button variant="outline" size="sm" onClick={reset}>
          Try again
        </Button>
      </div>
    </div>
  );
}
