import { defineConfig } from 'vite';

// Served at sokkerpro.com/realizemeeting/ (the Node server keeps the same prefix).
export default defineConfig({
  base: '/realizemeeting/',
  server: {
    port: 5180,
    proxy: {
      '/realizemeeting/api': 'http://127.0.0.1:7890',
      '/realizemeeting/lk': { target: 'http://127.0.0.1:7890', ws: true },
    },
  },
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
});
