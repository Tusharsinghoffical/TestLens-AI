interface DenoEnvLike {
  Deno?: {
    env?: {
      get?: (key: string) => string | undefined;
    };
  };
  process?: {
    env?: Record<string, string | undefined>;
  };
}

export function getEnv(key: string): string | undefined {
  const g = globalThis as unknown as DenoEnvLike;
  const denoVal = g.Deno?.env?.get?.(key);
  if (denoVal !== undefined) {
    return denoVal;
  }
  return g.process?.env?.[key];
}
