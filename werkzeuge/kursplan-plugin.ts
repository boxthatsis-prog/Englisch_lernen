import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import type { Lektion } from '../src/kern/inhalt.ts';
import { LEKTIONEN } from '../src/kern/kurs.ts';

/** Titel, Themen und Ziele aller Lektionen in einem kleinen Paket, damit die Kursübersicht nicht 60 Dateien laden muss */
export function kursplan(): Plugin {
  const ordner = path.resolve('inhalte');
  return {
    name: 'kursplan',
    resolveId: (id) => (id === 'virtual:kursplan' ? '\0kursplan' : undefined),
    load(id) {
      if (id !== '\0kursplan') return;
      const l = LEKTIONEN.map((x) => {
        const datei = path.join(ordner, `${x.replace('-', '/')}.json`);
        this.addWatchFile(datei);
        return { x, l: JSON.parse(readFileSync(datei, 'utf8')) as Lektion };
      });
      const woerter = new Set(l.flatMap(({ l }) => l.woerter.flatMap((w) => [w.en, ...(w.auchEn ?? [])])).filter((w) => /^[a-z]+$/.test(w)));
      return `export default ${JSON.stringify({ lektionen: l.map(({ x, l }) => ({ id: x, titel: l.titel, thema: l.thema, ziele: l.ziele, grammatik: l.grammatik.titel })), woerter: [...woerter] })}`;
    },
  };
}
