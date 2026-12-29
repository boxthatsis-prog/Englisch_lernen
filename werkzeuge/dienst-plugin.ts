import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/** Schreibt `dienst.js` (Service Worker) mit der Liste aller Programmdateien, damit die App ohne Netz startet. */
export const dienst = (version: string): Plugin => ({
  name: 'dienst',
  apply: 'build',
  generateBundle(_o, paket) {
    // Lektionen und Schriften gehören dazu, Ton und Aussprachemodell kommen erst beim Benutzen.
    const dateien = Object.keys(paket).filter((n) => !/\.(wasm|map)$/.test(n));
    const vorlage = readFileSync(path.resolve(import.meta.dirname, '../src/dienst/dienst.js'), 'utf8');
    this.emitFile({ type: 'asset', fileName: 'dienst.js', source: vorlage.replace("'__DATEIEN__'", JSON.stringify(['./', './app.webmanifest', './symbol.svg', './symbol-192.png', ...dateien.map((d) => `./${d}`)])).replace('__FASSUNG__', `${version}-${Date.now().toString(36)}`) });
  },
});
