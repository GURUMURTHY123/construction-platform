import { defineConfig } from 'tsup';

// The shared package is TypeScript source, so it is bundled into the server file; other dependencies are
// installed normally in the runtime image.
export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  noExternal: ['@site/shared'],
});
