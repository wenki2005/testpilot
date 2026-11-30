import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const configDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: configDir,
  // Keep lazy chunks in the page's /dify/ or /web/ workspace behind the gateway.
  base: './',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': 'http://127.0.0.1:4317',
      '/sample': 'http://127.0.0.1:4317',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // 依赖单独成 chunk，避免主包超过 500kB 警告。
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [{ name: 'vendor', test: /node_modules/ }],
        },
      },
    },
  },
});
