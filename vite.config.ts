import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 150000,
    modulePreload: false,
    // One self-contained JS file is intentional. The portable build inlines it for file:// use.
    chunkSizeWarningLimit: 560,
    cssCodeSplit: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
