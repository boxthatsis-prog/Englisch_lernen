// Rechnet die Programmsymbole aus oeffentlich/symbol.svg. Braucht Playwright mit Chromium: node werkzeuge/symbole.mjs
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const svg = readFileSync('oeffentlich/symbol.svg', 'utf8');
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const bild = async (pfad, groesse, { voll = false, rand = 0, grund = voll } = {}) => {
  const s = await b.newPage({ viewport: { width: groesse, height: groesse } });
  // Randlos für Android und iPhone, die selbst abrunden
  const inhalt = !grund && voll ? svg.replace(/<rect[^>]*rx="104"[^>]*\/>/, '') : voll ? svg.replace('rx="104"', '') : svg;
  await s.setContent(`<style>*{margin:0}body{width:${groesse}px;height:${groesse}px;display:grid;place-items:center;background:${grund ? '#16232d' : 'transparent'}}svg{width:${100 - 2 * rand}%;display:block}</style>${inhalt}`);
  await s.screenshot({ path: pfad, omitBackground: !grund });
  await s.close();
};
await bild('oeffentlich/symbol-192.png', 192);
await bild('oeffentlich/symbol-512.png', 512);
await bild('oeffentlich/symbol-180.png', 180, { voll: true, rand: 4 });
await bild('oeffentlich/symbol-voll-512.png', 512, { voll: true, rand: 12 });
await bild('bau/symbol.png', 1024);
await bild('bau/symbol-voll.png', 1024, { voll: true, rand: 17 });
// Vordergrund für Android. Das Handy schneidet außen ein Drittel weg, der Hintergrund kommt aus ic_launcher_background.
await bild('android/app/src/main/res/drawable-nodpi/symbol.png', 432, { voll: true, grund: false, rand: 17 });
await b.close();
