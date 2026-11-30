'use client';

import { AlertTriangle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ApiError } from '@/queries/fetch-json';

/** A failed query, with what went wrong (names only) and a retry. */
export function QueryError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const problems = error instanceof ApiError ? error.problems : [];
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm"
    >
      <div className="flex items-center gap-2 font-medium text-destructive">
        <AlertTriangle className="size-4" aria-hidden />
        {error instanceof ApiError && error.status === 503
          ? 'The dashboard is not configured'
          : 'Could not load this data'}
      </div>
      {problems.length ? (
        <ul className="list-disc pl-5 font-mono text-xs">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      ) : null}
      {onRetry ? (
        <Button variant="outline" size="sm" className="w-fit" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
