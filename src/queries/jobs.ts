import { jobUrlParams, type JobParams } from '@/lib/jobs';
import type { JobsResult } from '@/lib/queries';

import { pageQuery } from './page-query';

export const jobsQuery = pageQuery<JobParams, JobsResult>('jobs', '/api/admin/jobs', (p) => ({
  ...jobUrlParams(p),
  page: p.page > 1 ? p.page : undefined,
}));
