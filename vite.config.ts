import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

// Relative base: the build works from any sub-path (GitHub Pages, own server, …).
export default defineConfig({
  base: './',
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'RINGBUCH – Kugelstoß Performance',
        short_name: 'RINGBUCH',
        description: 'Trainings-, Leistungs- und Analyseplattform für Kugelstoßen. Lokal, offline, deine Daten.',
        lang: 'de',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#090C12',
        theme_color: '#090C12',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
        // text recognition for sprint photos (~7 MB): only loaded and kept on devices that use it
        globIgnores: ['**/tesseract-core*'],
        runtimeCaching: [{
          urlPattern: ({ url }) => /\/assets\/(tesseract-core|eng\.traineddata|eng-)/.test(url.pathname),
          handler: 'CacheFirst',
          options: { cacheName: 'ocr', expiration: { maxEntries: 4 } },
        }],
        // pdf.js worker for the PDF plan import is ~1.5 MB
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
