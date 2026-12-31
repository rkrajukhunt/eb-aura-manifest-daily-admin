import { adminGet, NotFoundError } from '@/lib/api';
import { loadRefundQuotes } from '@/lib/loaders';
import { isUuid } from '@/lib/params';

export const dynamic = 'force-dynamic';

export const GET = adminGet(async (_params, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  if (!isUuid(id)) throw new NotFoundError();
  return loadRefundQuotes(id);
});
