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
      // именно 127.0.0.1, а не localhost: в Windows localhost может уйти на IPv6 (::1), а uvicorn слушает IPv4
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
