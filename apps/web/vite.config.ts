import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// The dev server proxies /api to the local gateway so the browser sees one
// origin, exactly as in production where the gateway serves this build.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:8765', changeOrigin: true } },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rolldownOptions: {
      output: {
        // The 3D views share three.js; keep it in one chunk that only they load.
        codeSplitting: {
          groups: [
            // three.js core and the orbit controls, used by both 3D views.
            {
              name: 'three',
              test: /node_modules[\\/]three[\\/](build[\\/]three\.(core|module)\.js|examples[\\/]jsm[\\/]controls[\\/]OrbitControls\.js)/,
              priority: 20,
            },
          ],
        },
      },
    },
    // The two chunks over Vite's 500 kB default are three.js core (one 600 kB
    // module) and the force-graph stack (about 930 kB, including the WebGPU
    // build it imports). Both load only when a 3D view opens, never with the
    // shell (docs/3D_VISUALIZATION_ARCHITECTURE.md). Splitting the force-graph
    // stack further broke its class order at run time, so it stays whole.
    chunkSizeWarningLimit: 1000,
  },
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
});
