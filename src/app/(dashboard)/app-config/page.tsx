import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth';
import { loadAppConfig } from '@/lib/loaders';
import { prefetched } from '@/lib/server-query-client';
import { appConfigQuery } from '@/queries/app-config';

import { AppConfigView } from './app-config-view';

export const metadata: Metadata = { title: 'App versions & switches' };

export default async function AppConfigPage() {
  await requireAdmin();
  return (
    <HydrationBoundary state={await prefetched(appConfigQuery(), loadAppConfig)}>
      <AppConfigView />
    </HydrationBoundary>
  );
}
