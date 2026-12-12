import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const hasGlbCharacter = existsSync(resolve(__dirname, 'public/models/developer.glb'));

export default defineConfig({
  base: './',
  define: {
    __HAS_GLB_CHARACTER__: JSON.stringify(hasGlbCharacter),
  },
  build: {
    target: 'es2020',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
});
