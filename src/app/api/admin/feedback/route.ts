import { adminGet, rawParams } from '@/lib/api';
import { parseFeedbackParams } from '@/lib/feedback';
import { getMomentFeedback } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const GET = adminGet((searchParams) =>
  getMomentFeedback(parseFeedbackParams(rawParams(searchParams))),
);
