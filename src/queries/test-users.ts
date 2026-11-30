import type { TestUsersPageData } from '@/lib/loaders';
import { parseTestUserParams, type TestUserParams } from '@/lib/test-users';

import { pageQuery, urlWithoutDefaults } from './page-query';

export const testUsersQuery = pageQuery<TestUserParams, TestUsersPageData>(
  'test-users',
  '/api/admin/test-users',
  urlWithoutDefaults(parseTestUserParams),
);
