'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { parseAsInteger, useQueryState } from 'nuqs';

import { Button } from '@/components/ui/button';
import { formatNumber } from '@/lib/format';
import { pageRange } from '@/lib/params';

/**
 * Previous / next for a server-paged list, with the page in the URL
 * (`?page=`, or `paramKey` when a page has several lists).
 */
export function DataTablePagination({
  page,
  pageSize,
  total,
  paramKey = 'page',
}: {
  page: number;
  pageSize: number;
  total: number;
  paramKey?: string;
}) {
  const [, setPage] = useQueryState(
    paramKey,
    parseAsInteger.withOptions({ shallow: true, history: 'push', scroll: false }),
  );
  // A stale or hand-edited URL can point past the end; say so and offer the last page.
  const { from, to, pages, pastEnd } = pageRange(page, total, pageSize);
  const go = (target: number) => void setPage(target <= 1 ? null : target);

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground"
    >
      <span>
        {total === 0
          ? 'No results'
          : pastEnd
            ? `Past the last page · ${formatNumber(total)} total`
            : `Showing ${formatNumber(from)}–${formatNumber(to)} of ${formatNumber(total)}`}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => go(pastEnd ? pages : page - 1)}
        >
          <ChevronLeft />
          {pastEnd ? 'Last page' : 'Previous'}
        </Button>
        <span className="tabular-nums">
          Page {formatNumber(page)}
          {pastEnd ? '' : ` of ${formatNumber(pages)}`}
        </span>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => go(page + 1)}>
          Next
          <ChevronRight />
        </Button>
      </div>
    </nav>
  );
}
