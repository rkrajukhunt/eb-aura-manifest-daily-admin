import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import { loadSupport } from '@/lib/loaders';
import { parseSupportParams, type RawSearchParams } from '@/lib/params';
import { prefetched } from '@/lib/server-query-client';
import { supportQuery } from '@/queries/support';

import { SupportView } from './support-view';

export const metadata: Metadata = { title: 'Support' };

/**
 * Both support inboxes, newest first. Read-only: reply by email.
 *
 * - **App** — Settings → Support & Connect in the app (the app's database).
 * - **Website** — the /support form on the website (the website's own Supabase
 *   project, read over WEB_DATABASE_URL).
 */
export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const params = parseSupportParams(await searchParams);
  return (
    <HydrationBoundary state={await prefetched(supportQuery(params), () => loadSupport(params))}>
      <SupportView />
    </HydrationBoundary>
  );
}
