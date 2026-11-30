import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { requireAdmin } from '@/lib/auth';
import { loadUser } from '@/lib/loaders';
import { isUuid, parseUserDetailParams, type RawSearchParams } from '@/lib/params';
import { getServerQueryClient } from '@/lib/server-query-client';
import { userQuery } from '@/queries/user';

import { UserView } from './_components/user-view';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  // No lookup here: the title must not leak a name into history or logs.
  const { id } = await params;
  return { title: isUuid(id) ? `User ${id.slice(0, 8)}` : 'User' };
}

export default async function UserPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  await requireAdmin();
  const { id } = await params;
  const pages = parseUserDetailParams(await searchParams);
  const data = await loadUser(id, pages);
  if (!data) notFound();

  const queryClient = getServerQueryClient();
  queryClient.setQueryData(userQuery(id, pages).queryKey, data);
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <UserView id={id} />
    </HydrationBoundary>
  );
}
