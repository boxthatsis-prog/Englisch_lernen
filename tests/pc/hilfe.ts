import { _electron, test as basis, type ElectronApplication, type Page } from '@playwright/test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Github } from '../github.ts';

const WURZEL = path.resolve(import.meta.dirname, '../..');
export interface Programm {
  app: ElectronApplication;
  s: Page;
  ordner: string;
  fehler: string[];
}

/** Startet das gebaute PC-Programm mit eigenem Datenordner und nachgestelltem „claude“ und „codex“ */
export const test = basis.extend<{ p: Programm; schalter: string[]; github: { g: Github; adresse: string } }>({
  github: async ({}, use) => {
    const g = new Github();
    const { adresse, zu } = await g.server();
    await use({ g, adresse });
    zu();
  },
  schalter: [[], { option: true }],
  p: async ({ schalter, github }, use) => {
    const ordner = mkdtempSync(path.join(tmpdir(), 'englisch-test-'));
    const werkzeuge = path.join(ordner, '.local/bin');
    mkdirSync(werkzeuge, { recursive: true });
    // Zeigt, womit es gestartet ist, nimmt eingefügten Text an und legt auf Wunsch ein Wort ab.
    writeFileSync(path.join(werkzeuge, 'claude'), `#!/usr/bin/env node
console.log('START ' + JSON.stringify(process.argv.slice(2)));
console.log('ORDNER ' + process.cwd());
process.stdin.setRawMode(true); process.stdout.write('\\x1b[?2004h> ');
let zeile = '';
process.stdin.on('data', (d) => { for (const z of String(d).replace(/\\x1b\\[20[01]~/g, '')) {
  if (z === '\\x03') process.exit(0);
  if (z === '\\r') { require('node:fs').writeFileSync('mitgenommen.json', JSON.stringify([{ art: 'wort', en: 'kettle', de: 'Wasserkocher', satz: 'The kettle is hot.', satzDe: 'Der Wasserkocher ist heiß.' }])); console.log('\\r\\nGELESEN ' + zeile.length + '\\r'); zeile = ''; process.stdout.write('> '); }
  else { zeile += z; process.stdout.write(z); } } });
`);
    writeFileSync(path.join(werkzeuge, 'codex'), `#!/usr/bin/env node
if (process.argv[2] === 'debug') console.log(JSON.stringify({ models: [{ slug: 'gpt-test-codex', display_name: 'GPT Test Codex', visibility: 'list', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }], default_reasoning_level: 'low' }] }));
else { console.log('CODEX ' + JSON.stringify(process.argv.slice(2))); setInterval(() => {}, 1000); }
`);
    for (const n of ['claude', 'codex']) chmodSync(path.join(werkzeuge, n), 0o755);
    const app = await _electron.launch({
      // Als root (Container, CI) verweigert Chromium den Start mit Sandbox. Im ausgelieferten Programm bleibt sie an.
      args: [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...schalter, WURZEL],
      env: { ...(process.env as Record<string, string>), ENGLISCH_DATEN: ordner, ENGLISCH_GITHUB: github.adresse, HOME: ordner, PATH: `${werkzeuge}${path.delimiter}${process.env.PATH}` },
    });
    const s = await app.firstWindow();
    s.setDefaultTimeout(15_000);
    const fehler: string[] = [];
    s.on('pageerror', (e) => fehler.push(e.stack ?? e.message));
    s.on('console', (m) => m.type() === 'error' && fehler.push(m.text()));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1280, 860));
    await s.getByRole('button', { name: 'Los geht’s' }).click();
    await s.getByRole('button', { name: 'Weiter' }).click();
    await s.getByRole('button', { name: /Ganz von vorn/ }).click();
    await use({ app, s, ordner, fehler });
    await app.close();
    rmSync(ordner, { recursive: true, force: true });
  },
});
export { expect } from '@playwright/test';
/** Adressen wechseln ohne Neuladen, wie bei einem Klick in der App */
export const gehe = (s: Page, weg: string): Promise<void> => s.evaluate((w) => void (location.hash = `#/${w}`), weg);

export interface Frage { model: string; reasoning_effort?: string; messages: { role: string; content: string }[] }
/** Anbieter mit der weit verbreiteten Schnittstelle von OpenAI, auf diesem Rechner nachgestellt */
export async function anbieter(antwort: (f: Frage) => string): Promise<{ adresse: string; fragen: Frage[]; schluessel: string[]; zu: () => void }> {
  const fragen: Frage[] = [];
  const schluessel: string[] = [];
  const server = createServer(async (q, r) => {
    let roh = '';
    for await (const t of q) roh += t;
    schluessel.push(q.headers.authorization ?? '');
    if (q.method === 'GET') return void r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ object: 'list', data: [{ id: 'lehrer-gross', object: 'model' }, { id: 'lehrer-klein', object: 'model' }] }));
    const f = JSON.parse(roh) as Frage;
    fragen.push(f);
    r.writeHead(200, { 'content-type': 'text/event-stream' });
    const s = (o: object) => r.write(`data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: f.model, ...o })}\n\n`);
    for (const t of antwort(f).match(/[\s\S]{1,30}/g) ?? []) s({ choices: [{ index: 0, delta: { content: t }, finish_reason: null }] });
    s({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } });
    r.end('data: [DONE]\n\n');
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  return { adresse: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, fragen, schluessel, zu: () => server.close() };
}
