import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { requireAdmin } from '@/lib/auth';
import { loadUserData } from '@/lib/loaders';
import { isUuid, parseUserDataParams, type RawSearchParams } from '@/lib/params';
import { getServerQueryClient } from '@/lib/server-query-client';
import { userDataQuery } from '@/queries/user';

import { UserDataView } from '../_components/user-data-view';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  // No lookup: the title must not leak a name into history or logs.
  const { id } = await params;
  return { title: isUuid(id) ? `Data · ${id.slice(0, 8)}` : 'User data' };
}

export default async function UserDataPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const { id } = await params;
  const pages = parseUserDataParams(await searchParams);
  const data = await loadUserData(id, pages);
  if (!data) notFound();

  const queryClient = getServerQueryClient();
  queryClient.setQueryData(userDataQuery(id, pages).queryKey, data);
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <UserDataView id={id} />
    </HydrationBoundary>
  );
}
