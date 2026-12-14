import { describe, expect, it } from 'vitest';
import { buildCacheKey, getCandidatesForTask, run } from './index';

describe('@testlens/ai-gateway exports', () => {
  it('exports run, getCandidatesForTask, and buildCacheKey', () => {
    expect(typeof run).toBe('function');
    expect(typeof getCandidatesForTask).toBe('function');
    expect(typeof buildCacheKey).toBe('function');
  });
});
