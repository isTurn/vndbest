import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'icons', test: /[\\/]node_modules[\\/]@iconify-icons[\\/]/ },
            { name: 'locales', test: /[\\/]src[\\/]i18n[\\/]locales[\\/](zh|en|ja)\.json$/ },
          ],
        },
      },
      treeshake: {
        // Ionic registers elements through the used Vue wrappers. Its generated
        // component modules only prepare exported classes; unused ones can go.
        moduleSideEffects: [
          { test: /[\\/]@ionic[\\/]core[\\/]components[\\/]ion-[^\\/]+\.js$/, sideEffects: false },
        ],
      },
    },
  },
  server: {
    proxy: {
      // Match the longer sandbox prefix first: /api/vndb also matches it.
      '/api/vndb-sandbox': {
        target: 'https://beta.vndb.org/api/kana',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/vndb-sandbox/, ''),
      },
      '/api/vndb': {
        target: 'https://api.vndb.org/kana',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/vndb/, ''),
      },
    },
  },
})
