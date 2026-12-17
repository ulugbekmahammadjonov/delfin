import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

function versionManifestPlugin(buildId: string): Plugin {
  const defaultNotes = [
    "Yangi funksiyalar va tizim yaxshilanishlari ishga tushirildi",
    "Ma'lumotlar bilan ishlash tezligi va barqarorligi oshirildi",
    "Saqlangan seanslar, bronlar va CRM ma'lumotlari o'chib ketmaydi",
  ];

  const readReleaseNotes = (): string[] => {
    try {
      const notesPath = path.resolve(process.cwd(), 'release-notes.json');
      if (fs.existsSync(notesPath)) {
        const parsed = JSON.parse(fs.readFileSync(notesPath, 'utf-8'));
        if (Array.isArray(parsed?.notes) && parsed.notes.length > 0) {
          return parsed.notes.map((item: unknown) => String(item));
        }
      }
    } catch {
      // Fall back to default notes
    }
    return defaultNotes;
  };

  return {
    name: 'delfin-version-manifest',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify(
          {
            buildId,
            builtAt: new Date().toISOString(),
            notes: readReleaseNotes(),
          },
          null,
          2
        ),
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = (
    env.VITE_API_BASE_URL ||
    env.BASE_URL ||
    'http://127.0.0.1:8000'
  ).replace(/\/+$/, '');
  const buildId = process.env.VERCEL_GIT_COMMIT_SHA
    ? `${process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 8)}-${Date.now()}`
    : `${Date.now()}`;

  return {
    plugins: [react(), versionManifestPlugin(buildId)],
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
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
