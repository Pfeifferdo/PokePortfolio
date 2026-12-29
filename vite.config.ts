import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// base './' : läuft in jedem Unterordner (z. B. GitHub Pages) und auf Netlify.
export default defineConfig({
  base: './',
  build: { assetsDir: '', assetsInlineLimit: 0 },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeManifestIcons: false, // globPatterns erfasst sie schon (doppelte Einträge legen den Service Worker lahm)
      manifest: {
        name: 'PokéPortfolio',
        short_name: 'PokéPortfolio',
        description: 'Sammlung, Ausgaben und Marktwerte – lokal gespeichert',
        lang: 'de',
        theme_color: '#130d1f',
        background_color: '#130d1f',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'gengar-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'gengar-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'gengar-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Nur Dateien mit Prüfsumme im Namen dürfen ohne Versionsvermerk gespeichert werden.
        dontCacheBustURLsMatching: /-[\w-]{8}\.(js|css|webp|woff2)$/,
        globPatterns: ['**/*.{js,css,html,webp,woff2,png,webmanifest}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/assets\.tcgdex\.net\//,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'kartenbilder-v2', expiration: { maxEntries: 600 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
})
