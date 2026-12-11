import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    build: {
      outDir: 'dist-electron/main',
      rollupOptions: { input: 'src/main/index.ts' }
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
