import { defineConfig } from 'vitest/config'; 
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    open: false,
    headers: {
      'Content-Security-Policy': [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline'",
        // Exact Sentry ingest host from the project DSN (o4512036491755520).
        "connect-src 'self' http://localhost:8080 ws://localhost:5173 https://app.posthog.com https://o4512036491755520.ingest.us.sentry.io",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
      ].join('; '),
    },
    proxy: {
      '/api': { target: 'http://localhost:8080', changeOrigin: true },
    },
  },
  build: {
    rollupOptions: {
      // Chunks that import each other give a blank page at run time: stop the build instead.
      onwarn(warning, warn) {
        if (warning.message.includes('Circular chunk')) throw new Error(warning.message);
        warn(warning);
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('konva') || id.includes('react-konva')) return 'vendor-konva';
            if (id.includes('lucide-react')) return 'vendor-ui';
            if (id.includes('react') || id.includes('react-dom') || id.includes('react-router')) return 'vendor-react';
            if (id.includes('i18next')) return 'vendor-i18n';
            if (id.includes('zustand') || id.includes('immer')) return 'vendor-state';
            if (id.includes('jszip') || id.includes('file-saver')) return 'vendor-export';
          }
          // No chunks for our own code: canvas and stores import each other, and splitting them
          // makes one run before the other is ready (a blank page in production).
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
  }
});