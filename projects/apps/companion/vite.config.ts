import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const runtime = ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs'];
const binary = (name: string) => readFileSync(resolve(__dirname, '../../../node_modules/onnxruntime-web/dist', name));
const isolation = { 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Opener-Policy': 'same-origin' };

export default defineConfig(({ command }) => ({
  define: command === 'build' ? { 'process.env.NODE_ENV': JSON.stringify('production') } : {},
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/apps/companion',
  plugins: [
    react(),
    tailwindcss(),
    nxViteTsPaths(),
    {
      name: 'local-onnx-runtime',
      configureServer(server) {
        // The WebKit preview can fail to start the module worker after a 304 response.
        server.middlewares.use((req, _res, next) => {
          if (req.headers['sec-fetch-dest'] === 'worker' || req.headers.referer?.includes('kokoro.worker.ts')) delete req.headers['if-none-match'];
          next();
        });
        for (const name of runtime)
          server.middlewares.use(`/${name}`, (_req, res) => {
            for (const [key, value] of Object.entries(isolation)) res.setHeader(key, value);
            res.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
            res.end(binary(name));
          });
      },
      generateBundle() {
        for (const name of runtime) this.emitFile({ type: 'asset', fileName: name, source: binary(name) });
      },
    },
  ],
  worker: { format: 'es' },
  base: './',
  build: {
    lib: { entry: resolve(__dirname, 'src/main.tsx'), formats: ['iife'], name: 'Companion' },
    outDir: '../../../dist/apps/companion',
    emptyOutDir: true,
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    rollupOptions: {
      output: {
        // Chrome extension requires deterministic filenames
        entryFileNames: 'reader.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name].[ext]',
      },
    },
  },
  server: {
    headers: isolation,
    port: 4200,
    host: 'localhost',
  },
  preview: {
    port: 4300,
    host: 'localhost',
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
}));
