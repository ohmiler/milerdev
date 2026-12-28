import { describe, expect, it } from 'vitest';

import { REQUIRED_E2E_TABLES } from '../../scripts/e2e-fixture-database';

describe('E2E fixture database readiness', () => {
  it('requires the tables the fixtures write to', () => {
    expect(REQUIRED_E2E_TABLES).toEqual(expect.arrayContaining([
      'users',
      'courses',
      'lessons',
      'enrollments',
      'payments',
      'bundles',
      'bundle_courses',
      'certificates',
    ]));
  });
});
