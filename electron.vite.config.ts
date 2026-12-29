import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import path from 'node:path';
import { VERSION } from './vite.config.ts';
import { kursplan } from './werkzeuge/kursplan-plugin.ts';
import { lizenzen } from './werkzeuge/lizenzen-plugin.ts';

const w = (...p: string[]) => path.resolve(import.meta.dirname, ...p);
const liste = () => lizenzen(w('LIZENZEN-DRITTER.txt'), true);

/** PC-Programm. Alles wird gebündelt, nur node-pty liegt als Ordner daneben. */
export default defineConfig({
  main: {
    plugins: [liste()],
    build: { externalizeDeps: false, outDir: 'out/main', rollupOptions: { input: 'src/main/index.ts', external: ['electron'] } },
  },
  preload: {
    build: { externalizeDeps: false, outDir: 'out/preload', rollupOptions: { input: 'src/preload/index.ts', external: ['electron'], output: { format: 'cjs', entryFileNames: 'index.cjs' } } },
  },
  renderer: {
    root: 'src/oberflaeche',
    base: './',
    publicDir: w('oeffentlich'),
    plugins: [react(), kursplan(), liste()],
    define: { __VERSION__: JSON.stringify(VERSION) },
    worker: { format: 'es' },
    build: { outDir: w('out/renderer'), emptyOutDir: true, chunkSizeWarningLimit: 4000, assetsInlineLimit: 0, rollupOptions: { input: 'src/oberflaeche/index.html' } },
  },
});
