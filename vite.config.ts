import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'
import { uniqueMark } from './src/plugins/unique-mark.ts'

// oxlint-disable-next-line import/no-default-export
export default defineConfig({
  build: {
    reportCompressedSize: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'react-dom', test: /react-dom/ }],
        },
      },
    },
  },
  // ffmpeg spawns its own worker, pre-bundling breaks the worker url
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg'] },
  plugins: [
    react(),
    tailwindcss(),
    uniqueMark(),
    // oxlint-disable-next-line new-cap
    VitePWA({
      // the manifest is public/manifest.webmanifest, linked from index.html
      manifest: false,
      registerType: 'autoUpdate',
      workbox: { globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'] },
    }),
  ],
  // dedicated ports, so apps never collide when running together
  preview: { port: 4104, strictPort: true },
  server: { port: 5104, strictPort: true },
  test: {
    coverage: {
      exclude: ['**/hooks/**'],
      provider: 'v8' as const,
      thresholds: {
        100: true,
      },
    },
    environment: 'happy-dom',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
    reporters: ['dot'],
    setupFiles: ['./vitest.setup.ts'],
    silent: true,
  },
})
