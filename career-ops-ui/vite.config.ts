import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const apiPort = Number(process.env.CAREER_OPS_UI_PORT || 4310);
const devPort = Number(process.env.CAREER_OPS_UI_DEV_PORT || 4311);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // One dependency cache per dev port, so two dev servers never share one.
  cacheDir: `node_modules/.vite-${devPort}`,
  server: {
    host: '127.0.0.1',
    port: devPort,
    strictPort: true,
    proxy: {
      '/api': { target: `http://127.0.0.1:${apiPort}`, changeOrigin: false },
    },
  },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 1500 },
});
