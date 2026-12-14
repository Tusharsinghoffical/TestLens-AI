import { describe, expect, it } from 'vitest';
import { APP_NAME } from '@testlens/shared';

describe('desktop skeleton', () => {
  it('can import @testlens/shared', () => {
    expect(APP_NAME).toBe('TestLens AI');
  });
});
