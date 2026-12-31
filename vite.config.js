import fs from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import devApi from './scripts/dev-api.mjs'

const { version } = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), devApi()],
  build: { rollupOptions: { input: ['index.html', 'admin.html'] } },
  define: {
    // Same version Gradle stamps into the APK, so the app knows what it is running
    __APP_VERSION__: JSON.stringify(version),
  },
})
