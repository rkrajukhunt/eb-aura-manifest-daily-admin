import Link from 'next/link';

import { formatNumber } from '@/lib/format';
import { pageRange, withParams } from '@/lib/params';

export function Pagination({
  page,
  pageSize,
  total,
  basePath,
  params,
  paramKey = 'page',
  anchor,
}: {
  page: number;
  pageSize: number;
  total: number;
  basePath: string;
  params: Record<string, string | number | boolean | undefined>;
  /** URL param holding this list's page, when a page has several lists (#64). */
  paramKey?: string;
  /** Element id to land on after paging, so a list lower on the page stays in view. */
  anchor?: string;
}) {
  // A stale or hand-edited URL can point past the end; say so and offer the
  // last real page instead of printing a nonsense range like "401–8 of 8".
  const { from, to, pages, pastEnd } = pageRange(page, total, pageSize);
  const hash = anchor ? '#' + anchor : '';
  const href = (p: number) =>
    `${basePath}${withParams(params, { [paramKey]: p === 1 ? undefined : p })}${hash}`;

  return (
    <nav className="pagination" aria-label="Pagination">
      <span className="muted">
        {total === 0
          ? 'No results'
          : pastEnd
            ? `Past the last page · ${formatNumber(total)} total`
            : `Showing ${formatNumber(from)}–${formatNumber(to)} of ${formatNumber(total)}`}
      </span>
      <span className="pagination-links">
        {page > 1 ? (
          <Link className="button button-ghost" href={href(pastEnd ? pages : page - 1)} rel="prev">
            {pastEnd ? '← Last page' : '← Previous'}
          </Link>
        ) : (
          <span className="button button-ghost" aria-disabled>
            ← Previous
          </span>
        )}
        <span className="muted pagination-page">
          {pastEnd
            ? `Page ${formatNumber(page)}`
            : `Page ${formatNumber(page)} of ${formatNumber(pages)}`}
        </span>
        {page < pages ? (
          <Link className="button button-ghost" href={href(page + 1)} rel="next">
            Next →
          </Link>
        ) : (
          <span className="button button-ghost" aria-disabled>
            Next →
          </span>
        )}
      </span>
    </nav>
  );
}
