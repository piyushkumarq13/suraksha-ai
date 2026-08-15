import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// http://localhost:5173 — proxies /api and /socket.io to the Express backend.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: true },
      '/socket.io': { target: 'http://localhost:4000', ws: true, changeOrigin: true },
    },
  },
});