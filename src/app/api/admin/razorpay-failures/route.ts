import { adminGet } from '@/lib/api';
import { getRazorpayFailures } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export const GET = adminGet(() => getRazorpayFailures());
