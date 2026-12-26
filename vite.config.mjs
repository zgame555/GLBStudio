import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig({
  plugins: [viteSingleFile()],
  esbuild: { jsx: 'automatic' },
  build: { target: 'es2022', assetsInlineLimit: 60000000, chunkSizeWarningLimit: 15000 },
  assetsInclude: ['**/*.glb'],
})
