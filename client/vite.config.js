import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => ({
  plugins: [react()],

  // Dev server — proxy API and WebSocket to Express
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target:       'http://localhost:3001',
        changeOrigin: true,
      },
      '/socket.io': {
        target:       'http://localhost:3001',
        ws:           true,
        changeOrigin: true,
      },
    },
  },

  build: {
    // electron-builder picks up client/build per the "files" config in package.json
    outDir:    'build',
    sourcemap: false,
    // Eliminate console logs in production
    minify: 'esbuild',
    rollupOptions: {
      output: {
        // Stable chunk naming helps with caching
        manualChunks: {
          react:   ['react', 'react-dom'],
          router:  ['react-router-dom'],
          nacl:    ['tweetnacl', 'tweetnacl-util'],
          icons:   ['lucide-react'],
          socket:  ['socket.io-client'],
        },
      },
    },
  },

  optimizeDeps: {
    include: ['tweetnacl', 'tweetnacl-util'],
  },
}));
