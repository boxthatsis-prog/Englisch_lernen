import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { dienst } from './werkzeuge/dienst-plugin.ts';
import { kursplan } from './werkzeuge/kursplan-plugin.ts';
import { lizenzen } from './werkzeuge/lizenzen-plugin.ts';

export const VERSION = (JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8')) as { version: string }).version;

/** Handy-App: läuft im Browser, lässt sich installieren und steckt auch in der Android-App. */
export default defineConfig({
  root: 'src/oberflaeche',
  base: './',
  publicDir: path.resolve(import.meta.dirname, 'oeffentlich'),
  plugins: [react(), kursplan(), dienst(VERSION), lizenzen(path.resolve(import.meta.dirname, 'ausgabe/web/LIZENZEN-DRITTER.txt'), false)],
  define: { __VERSION__: JSON.stringify(VERSION) },
  worker: { format: 'es' },
  build: { outDir: path.resolve(import.meta.dirname, 'ausgabe/web'), emptyOutDir: true, chunkSizeWarningLimit: 2000, assetsInlineLimit: 0, target: 'es2022' },
  server: { port: 5199, strictPort: true, headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' } },
});
