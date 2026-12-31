import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

export default defineConfig({
  base: './',
  envDir: repoRoot,
  plugins: [react()],
  resolve: {
    alias: {
      '@nihongo/shared': path.resolve(repoRoot, 'packages/shared/src/index.ts'),
    },
  },
  server: {
    port: 5174,
    fs: {
      allow: [repoRoot],
    },
  },
});
