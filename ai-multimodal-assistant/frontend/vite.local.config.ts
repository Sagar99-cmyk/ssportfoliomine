import { defineConfig, mergeConfig } from 'vite';
import baseConfig from './vite.config';

// Local dev config: the assistant backend runs on port 8001 here because
// port 8000 is already used by the portfolio API in this workspace.
export default mergeConfig(
  baseConfig,
  defineConfig({
    server: {
      proxy: {
        '/api/ws': {
          target: 'ws://127.0.0.1:8001',
          ws: true,
        },
        '/api': {
          target: 'http://127.0.0.1:8001',
          changeOrigin: true,
        },
      },
    },
  }),
);
