import { PageBody } from '@/components/admin/page-header';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * Shown the moment a sidebar link is clicked, until the new page's first
 * bytes arrive, so a page change never waits on the server to look done.
 */
export default function Loading() {
  return (
    <PageBody>
      <div className="space-y-2" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </PageBody>
  );
}
