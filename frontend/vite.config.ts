import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // La actualización la aplica src/registrarSW.ts en un momento seguro (sin perder lo que se escribe).
      registerType: 'prompt',
      injectRegister: false,
      manifestFilename: 'manifest.json',
      manifest: {
        name: 'Mis gastos',
        short_name: 'Mis gastos',
        description: 'Registro de gastos con foto del comprobante, también sin señal.',
        lang: 'es-BO',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F6F7F9',
        theme_color: '#0F766E',
        icons: [
          { src: '/icono-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell: todo lo de la compilación queda guardado para abrir sin conexión.
        globPatterns: ['**/*.{js,css,html,woff2,svg,png,ico}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        // La API no se guarda en caché: los datos sin conexión viven en IndexedDB.
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
        // En la primera visita el service worker toma la página enseguida (ya sirve sin señal).
        clientsClaim: true,
      },
    }),
  ],
  server: {
    port: 5190,
    strictPort: true,
    // En desarrollo, /api va al backend local (mismo origen: la cookie de sesión funciona igual que en producción).
    proxy: {
      '/api': 'http://127.0.0.1:8010',
    },
  },
  preview: {
    port: 5191,
    strictPort: true,
  },
})
