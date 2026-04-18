import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    https: {
      key: fs.readFileSync('/Users/stanleytam/clawd/certs/apps.stanley-ai.com.key'),
      cert: fs.readFileSync('/Users/stanleytam/clawd/certs/apps.stanley-ai.com.crt'),
    },
  },
})
