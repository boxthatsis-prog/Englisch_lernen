import { copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'vite';

/* Baut die Programme der unsichtbaren Rechenfenster (Spracherkennung und Stimme) nach ressourcen/laufzeit/rechnen. */

const wurzel = path.resolve(import.meta.dirname, '..');
const ziel = path.join(wurzel, 'ressourcen/laufzeit/rechnen');
await rm(ziel, { recursive: true, force: true });
await mkdir(ziel, { recursive: true });
for (const art of ['hoeren', 'stimme'])
  await build({
    configFile: false, logLevel: 'warn', publicDir: false,
    build: {
      outDir: ziel, emptyOutDir: false, target: 'chrome140', modulePreload: false,
      rollupOptions: { input: path.join(wurzel, 'src', art, 'arbeit.ts'), external: ['onnxruntime-web/wasm'], output: { format: 'es', entryFileNames: `${art}.js`, paths: { 'onnxruntime-web/wasm': './ort.mjs' } } },
    },
  });
const ort = path.join(wurzel, 'node_modules/onnxruntime-web/dist');
await copyFile(path.join(ort, 'ort.wasm.min.mjs'), path.join(ziel, 'ort.mjs'));
for (const n of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) await copyFile(path.join(ort, n), path.join(ziel, n));
