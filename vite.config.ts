import { defineConfig } from 'vite';
import { apiMiddleware } from './src/server/api.js';

export default defineConfig({
  plugins: [{
    name: 'watercooler-api',
    configureServer(server) { server.middlewares.use(apiMiddleware()); },
    configurePreviewServer(server) { server.middlewares.use(apiMiddleware()); },
  }],
  // pre-bundled so the first visit doesn't trigger a mid-session reload
  optimizeDeps: { include: ['three', 'kokoro-js', '@huggingface/transformers'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
