import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base keeps the build portable for GitHub Pages project sites
// (https://<user>.github.io/<repo>/) and custom domains alike.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    // Built files live in docs/ so GitHub Pages can serve them straight from
    // the main branch (Settings → Pages → Deploy from a branch → /docs).
    outDir: 'docs',
    emptyOutDir: true,
  },
});
