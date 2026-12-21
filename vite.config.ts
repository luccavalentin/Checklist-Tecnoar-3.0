import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // O mapa do SOS (tela carregada sob demanda) entra no cache de dependências
  // já na partida: descoberto só ao abrir a central, o Vite recarregava a
  // página. O app SOS usa outro cache (ver `cacheDir` em vite.app.config.ts).
  optimizeDeps: { include: ['leaflet', 'react-leaflet', 'maplibre-gl', '@maplibre/maplibre-gl-leaflet'] },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon-64.png', 'apple-touch-icon.png', 'brand/*.svg', 'badge-96.png', 'notificacao-192.png'],
      manifest: {
        id: '/',
        name: 'Tecnoar Checklist',
        /* É o nome que fica embaixo do ícone depois de instalar. */
        short_name: 'Tecnoar Checklist',
        description:
          'Sistema operacional Tecnoar Freios: recepção, ordens de serviço, pátio, checklists técnicos e laboratório de peças.',
        lang: 'pt-BR',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#081830',
        theme_color: '#081830',
        categories: ['business', 'productivity', 'utilities'],
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        /* Push e clique em notificação moram em arquivo próprio: o service
           worker é gerado a cada build, e editar o gerado seria perder a
           edição no build seguinte. */
        importScripts: ['sw-notificacoes.js'],
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Gerador de PDF (~1,8 MB): baixa no primeiro laudo/relatório, não na instalação.
        globIgnores: ['**/*.map', '**/pdfmake-*.js', '**/vfs_fonts-*.js', '**/*maplibre-gl*'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: '/index.html',
        // Nunca servir resposta de API a partir de cache: dado operacional
        // desatualizado é pior do que estado de erro honesto.
        navigateFallbackDenylist: [
          /^\/api/,
          /^\/rest\/v1/,
          /^\/auth\/v1/,
          /^\/storage\/v1/,
          /^\/functions\/v1/,
          // /app/ é o SOS Tecnoar, outro aplicativo com service worker próprio.
          // Sem isto, num aparelho que já tem o Checklist instalado, abrir o
          // link do SOS mostraria a tela do Checklist no lugar.
          /^\/app(\/|$)/,
        ],
        runtimeCaching: [
          {
            // Depois do primeiro uso, o gerador de PDF fica guardado (funciona sem sinal).
            urlPattern: ({ url }) => /\/assets\/(pdfmake|vfs_fonts)-/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'gerador-pdf', expiration: { maxEntries: 4 } },
          },
          {
            // O desenho do mapa (~1 MB) baixa quando o primeiro mapa abre e fica guardado.
            urlPattern: ({ url }) => /\/assets\/[^/]*maplibre-gl/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'motor-do-mapa', expiration: { maxEntries: 6 } },
          },
          {
            // Ruas já vistas: quem conhece a região continua vendo sem sinal.
            urlPattern: ({ url }) => url.hostname === 'tiles.openfreemap.org',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'sos-mapa',
              expiration: { maxEntries: 800, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts-stylesheets' },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
          dados: ['@tanstack/react-query'],
          formularios: ['react-hook-form', '@hookform/resolvers', 'zod'],
        },
      },
    },
  },
  server: { port: 5173 },
})
