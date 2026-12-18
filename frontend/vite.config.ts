import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// VITE_BASE: carpeta donde se publica la app (en GitHub Pages es /<nombre-del-repositorio>/)
export default defineConfig({ base: process.env.VITE_BASE || '/', plugins: [react()], server: { port: 5173 } })
