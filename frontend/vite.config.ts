import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      // Seamlessly proxy API and media assets to the live Render backend
      proxy: {
        '/api': {
          target: 'https://ssportfoliomine.onrender.com',
          changeOrigin: true,
          secure: true,
        },
        '/uploads': {
          target: 'https://ssportfoliomine.onrender.com',
          changeOrigin: true,
          secure: true,
        },
        '/assets': {
          target: 'https://ssportfoliomine.onrender.com',
          changeOrigin: true,
          secure: true,
        },
        '/assistant': {
          target: 'https://ssportfoliomine.onrender.com',
          changeOrigin: true,
          secure: true,
        },
        '/admin/ai': {
          target: 'https://ssportfoliomine.onrender.com',
          changeOrigin: true,
          secure: true,
        },
      },
    },
  };
});
