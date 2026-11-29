/// <reference types="vitest/config" />
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import tailwindcss from 'tailwindcss';
import { msw } from 'msw/vite';

const contractsDir = fileURLToPath(new URL('../contracts', import.meta.url));
const dataDir = fileURLToPath(new URL('../data', import.meta.url));
const bff = 'http://localhost:5080';

/** The local basemap (hundreds of MB) is served separately (BFF wwwroot/tiles or a mount), never bundled. */
function dropBasemapFromBuild(): Plugin {
  let outDir = 'dist';
  return {
    name: 'zlapi-drop-basemap',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      rmSync(resolve(outDir, 'tiles/greece.pmtiles'), { force: true });
      rmSync(resolve(outDir, 'tiles/greece.pmtiles.sha256'), { force: true });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const mocks = env.VITE_MOCKS === '1';

  // In mock mode (MSW) nothing is proxied: /api is answered by the MSW worker.
  const proxy: Record<string, ProxyOptions> = mocks
    ? {}
    : {
        // The basemap (`make tiles`) is served from public/tiles in every dev mode.
        '/api': { target: bff, changeOrigin: false },
      };

  return {
    plugins: [
      react(),
      dropBasemapFromBuild(),
      // Serves /mockServiceWorker.js from the installed msw package (dev + mock mode only).
      ...(mocks ? [msw({ mode: 'worker-only' })] : []),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
        manifest: {
          name: 'zlAPI — Greek mountains',
          short_name: 'zlAPI',
          description: 'Plan, decide, stay safe and get help in the Greek mountains.',
          lang: 'el',
          start_url: '/plan',
          scope: '/',
          display: 'standalone',
          background_color: '#F3F4F0',
          theme_color: '#155E4B',
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: '/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // App shell + every route chunk (so /help works offline). Tiles and API are not precached.
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,json}'],
          globIgnores: ['**/tiles/*.pmtiles', 'mockServiceWorker.js'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/tiles\//, /^\/health/],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          clientsClaim: true,
          skipWaiting: true,
        },
        devOptions: { enabled: false },
      }),
    ],
    css: { postcss: { plugins: [tailwindcss()] } },
    resolve: {
      alias: {
        '@contracts': contractsDir,
        '@data': dataDir,
      },
    },
    worker: { format: 'es' },
    server: {
      port: 5173,
      strictPort: true,
      fs: { allow: ['.', contractsDir, dataDir] },
      proxy,
    },
    preview: { port: 4173, strictPort: true },
    build: {
      sourcemap: false,
      chunkSizeWarningLimit: 1200,
    },
    test: {
      environment: 'jsdom',
      globals: false,
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      css: false,
      restoreMocks: true,
      environmentOptions: { jsdom: { url: 'http://localhost:3000/' } },
    },
  };
});
