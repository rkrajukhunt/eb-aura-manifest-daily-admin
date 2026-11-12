import Link from 'next/link';

import { formatNumber } from '@/lib/format';
import { withParams } from '@/lib/params';

export function Pagination({
  page,
  pageSize,
  total,
  basePath,
  params,
}: {
  page: number;
  pageSize: number;
  total: number;
  basePath: string;
  params: Record<string, string | number | boolean | undefined>;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  // A stale or hand-edited URL can point past the end; say so and offer the
  // last real page instead of printing a nonsense range like "401–8 of 8".
  const pastEnd = total > 0 && page > pages;
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const href = (p: number) => `${basePath}${withParams(params, { page: p === 1 ? undefined : p })}`;

  return (
    <nav className="pagination" aria-label="Pagination">
      <span className="muted">
        {total === 0
          ? 'No results'
          : pastEnd
            ? `Past the last page · ${formatNumber(total)} total`
            : `${formatNumber(from)}–${formatNumber(to)} of ${formatNumber(total)}`}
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
