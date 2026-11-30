import { Skeleton } from '@/components/ui/skeleton';

/**
 * Shown the moment a sidebar link is clicked, while the server checks the
 * session and starts the page's query. Next prefetches this shell for every
 * link in view, so navigation never waits on a blank screen.
 */
export default function DashboardLoading() {
  return (
    <div
      data-slot="page"
      aria-busy="true"
      aria-label="Loading"
      className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8"
    >
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-80" />
    </div>
  );
}
