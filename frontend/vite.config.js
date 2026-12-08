import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// /api/* в режиме разработки уходит на будущий backend (FastAPI + LangGraph) на порту 8000.
// Так браузер обращается к «своему» адресу, и CORS настраивать не нужно.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
})
