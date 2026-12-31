'use client';

import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';

import { CopyButton } from '@/components/admin/copy-button';
import { KeyValues } from '@/components/admin/display';
import { EmptyState } from '@/components/admin/empty-state';
import { SectionCard } from '@/components/admin/section-card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/format';
import {
  formatMoney,
  REFUND_STATE_LABELS,
  refundNotes,
  refundOrderLink,
  refundPercent,
  refundStoreLabel,
  type RefundQuote,
  type RefundQuotes,
} from '@/lib/refunds';
import { refundQuotesQuery } from '@/queries/user';

const SOURCE_LABELS: Record<RefundQuotes['unavailable'][number], string> = {
  revenuecat: 'Google Play and App Store payments',
  razorpay: 'Razorpay payments',
};

/** Loads on its own: it asks Google, RevenueCat and Razorpay, and must not slow the page. */
export function RefundCard({ id, timeZone }: { id: string; timeZone: string }) {
  const query = useQuery(refundQuotesQuery(id));
  return (
    <SectionCard
      id="refund"
      title="Refund"
      description="Amount paid × time left ÷ full plan time. This card only shows the amount."
    >
      {query.data ? (
        query.data.ok ? (
          <RefundList data={query.data.data} timeZone={timeZone} />
        ) : (
          <p className="text-sm text-destructive">{query.data.message}</p>
        )
      ) : query.isError ? (
        <p className="text-sm text-destructive">The refund amount could not be loaded.</p>
      ) : (
        <Skeleton className="h-24" />
      )}
    </SectionCard>
  );
}

export function RefundList({ data, timeZone }: { data: RefundQuotes; timeZone: string }) {
  return (
    <div className="grid gap-5">
      {data.unavailable.map((source) => (
        <p key={source} className="text-sm text-destructive">
          {SOURCE_LABELS[source]} could not be read just now. Reload to try again.
        </p>
      ))}
      {data.quotes.length === 0 && data.unavailable.length === 0 ? (
        <EmptyState title="No payments" />
      ) : null}
      {data.quotes.map((quote) => (
        <RefundItem
          key={`${quote.store}-${quote.productId}-${quote.orderId}`}
          quote={quote}
          timeZone={timeZone}
        />
      ))}
    </div>
  );
}

const muted = 'text-muted-foreground';

function RefundItem({ quote, timeZone }: { quote: RefundQuote; timeZone: string }) {
  const link = refundOrderLink(quote);
  const percent = refundPercent(quote);
  const open = quote.state === 'refundable';
  // Old and test payments stay short: one line each.
  const detailed = open || quote.state === 'unknown' || quote.accessActive;
  const date = (iso: string | null) => formatDateTime(iso, timeZone);

  return (
    <div className="grid gap-3 not-first:border-t not-first:pt-5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{refundStoreLabel(quote.store)}</span>
        <span className={muted}>{quote.productId}</span>
        <Badge variant={open ? 'default' : 'outline'}>{REFUND_STATE_LABELS[quote.state]}</Badge>
        {quote.state === 'refunded' && quote.accessActive ? (
          <Badge variant="destructive">Premium still on</Badge>
        ) : null}
      </div>

      {open && quote.refundable !== null ? (
        <p className="flex flex-wrap items-baseline gap-2">
          <span className="text-2xl font-semibold tabular-nums">
            {formatMoney(quote.refundable, quote.currency)}
          </span>
          <span className={`text-sm ${muted}`}>
            to refund{percent === null ? '' : ` · ${percent}% of the payment`}
          </span>
        </p>
      ) : null}

      {detailed ? (
        <KeyValues
          items={[
            {
              label: quote.amountSource === 'payment' ? 'Paid' : 'Plan price',
              value: quote.paid === null ? null : formatMoney(quote.paid, quote.currency),
            },
            ...(quote.refunded > 0
              ? [
                  {
                    label: 'Already refunded',
                    value: formatMoney(quote.refunded, quote.currency),
                  },
                ]
              : []),
            {
              label: 'Days used',
              value: quote.usedDays === null ? null : `${quote.usedDays} of ${quote.totalDays}`,
            },
            { label: 'Days left', value: quote.leftDays === null ? null : `${quote.leftDays}` },
            {
              label: 'Paid period',
              value: quote.periodStart
                ? `${date(quote.periodStart)} – ${date(quote.periodEnd)}`
                : null,
            },
          ]}
        />
      ) : (
        <p className={`text-sm ${muted}`}>
          {date(quote.periodStart)} – {date(quote.periodEnd)}
        </p>
      )}

      {refundNotes(quote).map((note) => (
        <p key={note} className={`text-sm ${muted}`}>
          {note}
        </p>
      ))}

      {quote.orderId ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono break-all">{quote.orderId}</span>
          <CopyButton value={quote.orderId} />
          {link ? (
            <a
              className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
              href={link.url}
              target="_blank"
              rel="noreferrer"
            >
              {link.label}
              <ExternalLink className="size-3" />
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
