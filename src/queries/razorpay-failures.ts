import type { RazorpayFailuresResult } from '@/lib/queries';

import { pageQuery } from './page-query';

export const razorpayFailuresQuery = pageQuery<Record<string, never>, RazorpayFailuresResult>(
  'razorpay-failures',
  '/api/admin/razorpay-failures',
  () => ({}),
);
