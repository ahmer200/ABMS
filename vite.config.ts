import fs from 'fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function getNextAppVersion(isBuild: boolean): { version: string; buildNumber: number } {
  const versionFile = path.resolve(import.meta.dirname, 'app-version.json');
  let minor = 0;
  let major = 1;
  let buildNumber = 1;

  if (fs.existsSync(versionFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf-8'));
      major = Number(parsed.major) || 1;
      minor = Number(parsed.minor) || 0;
      buildNumber = Number(parsed.buildNumber) || 1;
    } catch {
      major = 1;
      minor = 0;
      buildNumber = 1;
    }
  }

  if (isBuild) {
    minor += 1;
    buildNumber += 1;
    try {
      fs.writeFileSync(
        versionFile,
        JSON.stringify({ major, minor, buildNumber, updatedAt: new Date().toISOString() }, null, 2),
        'utf-8'
      );
    } catch {
      // Ignore write error in read-only environments
    }
  }

  return { version: `${major}.${minor}`, buildNumber };
}

function abmsVersionPlugin(version: string, buildNumber: number, builtAt: string): Plugin {
  const payload = JSON.stringify(
    {
      app: 'abms-aqsa',
      name: 'Aqsa Business Management System',
      shortName: 'ABMS',
      version,
      buildNumber,
      builtAt,
      developer: 'Ahmer Iqbal',
    },
    null,
    2
  );

  return {
    name: 'abms-auto-version-manifest',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.end(payload);
      });
    },
    closeBundle() {
      const distDir = path.resolve(import.meta.dirname, 'dist');
      if (fs.existsSync(distDir)) {
        fs.writeFileSync(path.join(distDir, 'version.json'), payload, 'utf-8');
      }
    },
  };
}

export default defineConfig(({ command }) => {
  const builtAt = new Date().toISOString();
  const { version, buildNumber } = getNextAppVersion(command === 'build');

  return {
    base: './',
    define: {
      __APP_VERSION__: JSON.stringify(version),
      __APP_BUILD_NUMBER__: JSON.stringify(buildNumber),
      __APP_BUILT_AT__: JSON.stringify(builtAt),
    },
    plugins: [
      react(),
      tailwindcss(),
      abmsVersionPlugin(version, buildNumber, builtAt),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'apple-touch-icon.png',
          'logo-abms.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'assets/aistudio/1792354305419_957ebff5.png',
        ],
        manifest: {
          id: '/',
          name: 'ABMS - Aqsa Business Management System',
          short_name: 'ABMS',
          description:
            'Aqsa Business Management System for Nazim Ahmer Nagina (N.A GEMS). Developed by Ahmer Iqbal.',
          theme_color: '#0A1428',
          background_color: '#0A1428',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,woff,woff2}'],
          globIgnores: ['**/version.json', '**/assets/aistudio/1792354305419_957ebff5.png'],
          runtimeCaching: [
            {
              urlPattern: /\/version\.json(\?.*)?$/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'classic',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
