import { adminGet, NotFoundError } from '@/lib/api';
import { isUuid } from '@/lib/params';
import { getSupportTicket } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const GET = adminGet(async (_search, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const ticket = isUuid(id) ? await getSupportTicket(id) : null;
  if (!ticket) throw new NotFoundError();
  return ticket;
});
