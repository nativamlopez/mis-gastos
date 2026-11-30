import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Se publica en GitHub Pages: https://nativamlopez.github.io/mis-gastos/
// (BASE permite publicarla en otra ruta, por ejemplo BASE=/ en un dominio propio).
const BASE_PUBLICADA = process.env.BASE ?? '/mis-gastos/'

export default defineConfig(({ command, isPreview }) => {
  // Desarrollo en "/"; la compilación y su vista previa (npm run preview) en la ruta publicada.
  const base = command === 'build' || isPreview ? BASE_PUBLICADA : '/'
  return {
    base,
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
          description: 'Registro de gastos con foto del comprobante. Funciona sin señal; todo queda en el celular.',
          lang: 'es-BO',
          start_url: '.',
          scope: '.',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#F6F7F9',
          theme_color: '#0F766E',
          icons: [
            { src: 'icono-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // Toda la app (incluidas las librerías del Excel) queda guardada: funciona sin señal.
          globPatterns: ['**/*.{js,css,html,woff2,svg,png,ico}'],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          navigateFallback: `${base}index.html`,
          runtimeCaching: [],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
        },
      }),
    ],
    // exceljs (~0,9 MB) va en su propio archivo y solo se carga al exportar.
    build: { chunkSizeWarningLimit: 1000 },
    server: {
      port: 5190,
      strictPort: true,
    },
    preview: {
      port: 5191,
      strictPort: true,
    },
  }
})
