import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The backend API server. In dev the Vite server proxies these paths to the backend
// so the React app can call /api/... same-origin (no CORS needed).
const API = process.env.BACKEND_URL || 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.FRONTEND_PORT || 5173),
    proxy: {
      '/api': { target: API, changeOrigin: true },
      '/js/products.js': { target: API, changeOrigin: true },
      '/uploads': { target: API, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
  },
});
