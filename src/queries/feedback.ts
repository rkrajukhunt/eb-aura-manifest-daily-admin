import { parseFeedbackParams } from '@/lib/feedback';
import type { FeedbackResult } from '@/lib/queries';

import { pageQuery, urlWithoutDefaults } from './page-query';

export const feedbackQuery = pageQuery<ReturnType<typeof parseFeedbackParams>, FeedbackResult>(
  'feedback',
  '/api/admin/feedback',
  urlWithoutDefaults(parseFeedbackParams),
);
