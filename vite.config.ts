import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { imagetools } from 'vite-imagetools';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    base: '/',
    plugins: [
      react(),
      tailwindcss(),
      // Photos ship as sized WebP (see src/assets/images) instead of the
      // full-size JPGs in the repo; conversion happens at build time.
      imagetools(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      // Keep the third-party libraries in their own files so a change to the app
      // code does not force the browser to download the whole world again, and so
      // the heavy ones (Excel, charts) only load with the screen that uses them.
      rollupOptions: {
        // /register is a plain static page (register.html) so students reach
        // the Google form without downloading the operations app first.
        input: {
          main: path.resolve(import.meta.dirname, 'index.html'),
          register: path.resolve(import.meta.dirname, 'register.html'),
        },
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return;
            if (id.includes('xlsx')) return 'vendor-excel';
            // The whole chart family has to travel together, otherwise one of its
            // helpers lands in the always-loaded vendor file and drags the charts in.
            if (
              /node_modules\/(recharts|react-smooth|victory-vendor|d3-[a-z]+|internmap|decimal\.js-light|fast-equals|tiny-invariant|eventemitter3)/.test(
                id
              )
            ) {
              return 'vendor-charts';
            }
            if (id.includes('@supabase')) return 'vendor-supabase';
            if (id.includes('lucide-react')) return 'vendor-icons';
            return 'vendor';
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify - file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
