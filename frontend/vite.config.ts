import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

const apiTarget = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3001';

export default defineConfig({
  server: {
    proxy: {
      '/api/v1/map/live': { target: apiTarget, ws: true },
      '/api/v1/me/chat-live': { target: apiTarget, ws: true },
      '/api': apiTarget,
      '/admin': apiTarget,
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Activate updates once all tabs using the previous version close.
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'pwa-192.png', 'pwa-512.png'],
      manifest: {
        name: 'La Moto — Мотобарахолка',
        short_name: 'La Moto',
        description: 'Мотооголошення та підбір запчастин за 3D-моделлю',
        theme_color: '#0a0a0a',
        background_color: '#0a0a0a',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        lang: 'uk',
        orientation: 'portrait-primary',
        icons: [
          {
            src: '/pwa-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        importScripts: ['/chat-push.js'],
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin && url.pathname.startsWith('/api/v1/category-photos/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'la-moto-category-photos-v1',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 64, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
        ],
        navigateFallbackDenylist: [/^\/(?:api|admin)(?:\/|$)/],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        globIgnores: ['**/heic-to-*.js'],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
      },
      devOptions: {
        enabled: true,
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
