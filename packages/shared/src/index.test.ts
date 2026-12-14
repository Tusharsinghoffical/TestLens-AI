import { describe, expect, it } from 'vitest';
import { APP_NAME } from './index';

describe('@testlens/shared', () => {
  it('exports APP_NAME', () => {
    expect(APP_NAME).toBe('TestLens AI');
  });
});
