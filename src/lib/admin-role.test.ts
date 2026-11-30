import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { hasAdminRole } from './admin-role.ts';

describe('hasAdminRole', () => {
  it('accepts only role "admin"', () => {
    assert.equal(hasAdminRole({ role: 'admin' }), true);
    assert.equal(hasAdminRole({ role: 'Admin' }), false);
    assert.equal(hasAdminRole({ role: 'viewer' }), false);
    assert.equal(hasAdminRole({ roles: ['admin'] }), false);
  });

  it('rejects anything that is not metadata', () => {
    assert.equal(hasAdminRole(undefined), false);
    assert.equal(hasAdminRole(null), false);
    assert.equal(hasAdminRole('admin'), false);
    assert.equal(hasAdminRole({}), false);
  });
});
