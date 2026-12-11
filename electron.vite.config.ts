import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { builtinModules } from 'node:module'

const external = [
  ...builtinModules,
  ...builtinModules.map((item) => `node:${item}`),
  'electron',
  'better-sqlite3',
  'ffmpeg-static',
  'fluent-ffmpeg',
  'express',
  'multer',
  'qrcode',
  'ws',
  'docx',
  'pdfkit',
  'pptxgenjs'
]

export default defineConfig({
  main: {
    build: {
      outDir: 'dist-electron/main',
      sourcemap: false,
      rollupOptions: {
        external,
        input: 'src/main/index.ts'
      }
    }
  },
  preload: {
    build: {
      outDir: 'dist-electron/preload',
      rollupOptions: { input: 'src/preload/index.ts' }
    }
  },
  renderer: {
    root: '.',
    build: {
      outDir: 'dist-electron/renderer',
      emptyOutDir: true,
      rollupOptions: { input: 'index.html' }
    },
    plugins: [react()]
  }
})
