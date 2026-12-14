import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = (
    env.VITE_API_BASE_URL ||
    env.BASE_URL ||
    'http://127.0.0.1:8000'
  ).replace(/\/+$/, '');

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
      extensions: ['.mjs', '.js', '.ts', '.jsx', '.tsx', '.json'],
    },
    server: {
      proxy: {
        '/api/': { target: apiTarget, changeOrigin: true, secure: false },
        '/order/': { target: apiTarget, changeOrigin: true, secure: false },
        '/rooms/': { target: apiTarget, changeOrigin: true, secure: false },
        '/client/': { target: apiTarget, changeOrigin: true, secure: false },
        '/products/': { target: apiTarget, changeOrigin: true, secure: false },
        '/cashier/': { target: apiTarget, changeOrigin: true, secure: false },
        '/staff/': { target: apiTarget, changeOrigin: true, secure: false },
        '/tariff_settings/': { target: apiTarget, changeOrigin: true, secure: false },
      },
    },
  };
});
