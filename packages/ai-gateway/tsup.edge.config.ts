import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { 'ai-gateway': 'src/index.ts' },
  outDir: '../../supabase/functions/_shared',
  format: ['esm'],
  dts: true,
  clean: false,
  bundle: true,
  platform: 'neutral',
  target: 'es2022',
  noExternal: [/.*/],
  outExtension: () => ({ js: '.js' }),
  banner: {
    js: '// Bundled @testlens/ai-gateway for Supabase Edge Functions (Deno). Do not edit directly.',
  },
});
