import { adminGet, NotFoundError, rawParams } from '@/lib/api';
import { loadUserData } from '@/lib/loaders';
import { parseUserDataParams } from '@/lib/params';

export const dynamic = 'force-dynamic';

export const GET = adminGet(
  async (searchParams, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const data = await loadUserData(id, parseUserDataParams(rawParams(searchParams)));
    if (!data) throw new NotFoundError();
    return data;
  },
);
