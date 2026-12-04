import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5182,
    proxy: {
      '/Admin': 'http://localhost:5000',
      '/Cube': 'http://localhost:5000',
      '/Sso': 'http://localhost:5000',
      '/Auth': 'http://localhost:5000',
      '/Mfa': 'http://localhost:5000',
      '/Ai': 'http://localhost:5000',
      '/Notify': 'http://localhost:5000',
      '/api': 'http://localhost:5000',
    },
  },
  build: {
    outDir: '../wwwroot',
    emptyOutDir: true,
  },
});
