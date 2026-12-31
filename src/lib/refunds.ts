/**
 * The refund card on a user's page: the quote the backend works out
 * (`GET /v1/admin/users/:id/refund-quotes`), its labels and its links. The card
 * only shows an amount; the refund is made in the store. Pure, so it is unit
 * tested directly (refunds.test.ts).
 */

export type RefundState =
  'refundable' | 'refunded' | 'trial' | 'ended' | 'unpaid' | 'test' | 'unknown';

export interface RefundQuote {
  store: string;
  productId: string;
  orderId: string | null;
  currency: string;
  paid: number | null;
  /** `list_price`: the plan's price, because the payment itself could not be read. */
  amountSource: 'payment' | 'list_price';
  refunded: number;
  fullyRefunded: boolean;
  periodStart: string | null;
  periodEnd: string | null;
  accessEnds: string | null;
  state: RefundState;
  refundable: number | null;
  totalDays: number | null;
  usedDays: number | null;
  leftDays: number | null;
  accessActive: boolean;
}

export interface RefundQuotes {
  generatedAt: string;
  quotes: RefundQuote[];
  unavailable: ('revenuecat' | 'razorpay')[];
}

/** What the card gets: the quotes, or one sentence on why there are none. */
export type RefundCardData = { ok: true; data: RefundQuotes } | { ok: false; message: string };

export const REFUND_STATE_LABELS: Record<RefundState, string> = {
  refundable: 'Can be refunded',
  refunded: 'Already refunded',
  trial: 'Free trial, nothing paid',
  ended: 'Period over',
  unpaid: 'Nothing was charged',
  test: 'Test purchase, no real money',
  unknown: 'Cannot be worked out',
};

const STORE_LABELS: Record<string, string> = {
  play_store: 'Google Play',
  app_store: 'App Store',
  razorpay: 'Razorpay',
};

export function refundStoreLabel(store: string): string {
  return STORE_LABELS[store] ?? store;
}

/** "₹142.14", "$4.99"; an unknown code is printed as it is. */
export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/** Emperor Brains LLP in Play Console; the page asks for its own Google sign-in. */
const PLAY_DEVELOPER_ID = '8713719172341584653';

/** Where the refund is made. Apple has no page for it: only Apple refunds. */
export function refundOrderLink(quote: RefundQuote): { label: string; url: string } | null {
  if (!quote.orderId) return null;
  const id = encodeURIComponent(quote.orderId);
  if (quote.store === 'play_store') {
    return {
      label: 'Open order in Google Play',
      url: `https://play.google.com/console/u/0/developers/${PLAY_DEVELOPER_ID}/orders/${id}`,
    };
  }
  if (quote.store === 'razorpay') {
    return {
      label: 'Open payment in Razorpay',
      url: `https://dashboard.razorpay.com/app/payments/${id}`,
    };
  }
  return null;
}

/** The refund as a share of the payment, for Play Console, which asks for a % or a pre-tax amount. */
export function refundPercent(quote: RefundQuote): number | null {
  if (quote.state !== 'refundable' || !quote.paid || !quote.refundable) return null;
  return Math.round((quote.refundable / quote.paid) * 10_000) / 100;
}

/** What to know before refunding this payment; at most a sentence or two each. */
export function refundNotes(quote: RefundQuote): string[] {
  const notes: string[] = [];
  if (quote.state === 'refunded' && quote.accessActive) {
    notes.push(
      'The money is back, but Premium is still on. In Google Play this happens with “Refund only”; “Refund and revoke” also ends Premium.',
    );
  }
  if (quote.state === 'refundable' && quote.amountSource === 'list_price') {
    notes.push(
      quote.store === 'app_store'
        ? 'Based on the price RevenueCat has. An offer may have made the real payment lower.'
        : 'Google could not be asked for the real payment, so this uses the plan price. Check the order before refunding.',
    );
  }
  if (quote.state === 'refundable' && quote.store === 'app_store') {
    notes.push('Only Apple can refund this. The user asks at reportaproblem.apple.com.');
  }
  if (quote.state === 'refundable' && quote.store === 'play_store') {
    notes.push(
      'A partial refund may leave Premium and renewal on. Check both in Google Play afterwards.',
    );
  }
  if (quote.state === 'refundable' && quote.store === 'razorpay') {
    notes.push('A partial refund leaves Premium and renewal on. A full refund ends both.');
  }
  return notes;
}
