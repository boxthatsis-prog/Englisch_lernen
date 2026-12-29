// Rauchtest für das fertig gepackte PC-Programm: node werkzeuge/paket-pruefen.mjs <Programmdatei>
// Startet es mit eigenem Datenordner, öffnet eine Lektion, spielt Ton ab, lädt das Aussprachemodell, startet ein Terminal und schließt das Programm.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

const datei = process.argv[2];
if (!datei || !existsSync(datei)) throw new Error(`Programm nicht gefunden: ${datei}`);

const daten = mkdtempSync(path.join(tmpdir(), 'englisch-paket-'));
// Nachgebautes „claude“: So lässt sich das Terminal ohne Konto prüfen. Es zeigt seinen Ordner und wiederholt eine Eingabe.
const werkzeuge = path.join(daten, 'werkzeuge');
mkdirSync(werkzeuge);
if (process.platform === 'win32') writeFileSync(path.join(werkzeuge, 'claude.cmd'), '@echo off\r\necho Ordner %CD%\r\nset /p z=Bereit\r\necho Gelesen %z%\r\n');
else writeFileSync(path.join(werkzeuge, 'claude'), '#!/bin/sh\necho "Ordner $PWD"; printf Bereit; read -r z; echo "Gelesen $z"\n', { mode: 0o755 });
const PFAD = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
const p = spawn(path.resolve(datei), ['--remote-debugging-port=0', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])], {
  env: { ...process.env, [PFAD]: `${werkzeuge}${path.delimiter}${process.env[PFAD]}`, ENGLISCH_DATEN: daten, HOME: daten }, stdio: ['ignore', 'ignore', 'pipe'],
});
let browser;
try {
  const adresse = await new Promise((ok, nein) => {
    const uhr = setTimeout(() => nein(new Error('Das Programm ist nicht gestartet.')), 90_000);
    let t = '';
    p.stderr.on('data', (d) => {
      t += d;
      const m = /DevTools listening on (ws:\S+)/.exec(t);
      if (m) { clearTimeout(uhr); ok(m[1]); }
    });
    p.once('exit', (c) => nein(new Error(`Programm endete mit ${c}: ${t.slice(-800)}`)));
  });
  // Erst verbinden, wenn das Fenster steht. Der allererste Start dauert unter Windows lange, weil der Virenschutz alles prüft.
  for (let i = 0; !(await (await fetch(`http://${new URL(adresse).host}/json/list`)).json()).some((z) => z.type === 'page' && z.url.startsWith('app:')); i++) {
    if (i > 900) throw new Error('Das Hauptfenster ist nicht erschienen.');
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.connectOverCDP(adresse, { timeout: 120_000 });
  const k = browser.contexts()[0];
  const s = k.pages()[0] ?? (await k.waitForEvent('page'));
  s.setDefaultTimeout(30_000);
  const fehler = [];
  s.on('pageerror', (e) => fehler.push(e.message));
  const gehe = (weg) => s.evaluate((w) => { location.hash = `#/${w}`; }, weg);

  await s.getByRole('button', { name: 'Los geht’s' }).click();
  await s.getByRole('button', { name: 'Weiter' }).click();
  await s.getByRole('button', { name: /Ganz von vorn/ }).click();
  await s.getByRole('heading', { name: 'Fahrplan für heute' }).waitFor();
  console.log('Start in Ordnung.');

  // Ton und Aussprachemodell liegen im Archiv und müssen sich dort lesen lassen.
  await gehe('lektion/a1-01/dialog');
  await s.getByRole('button', { name: 'Dialog abspielen' }).click();
  await s.locator('.stumm li.spielt').waitFor();
  const groesse = await s.evaluate(async () => (await (await fetch('./laute/laute.onnx')).arrayBuffer()).byteLength);
  if (groesse < 50e6) throw new Error(`Das Aussprachemodell ist unvollständig (${groesse} Byte).`);
  console.log('Ton und Aussprachemodell in Ordnung.');

  await gehe('lehrer/claude');
  const start = s.getByRole('button', { name: 'Claude Code starten' });
  const schirm = s.locator('.xterm-rows');
  const steht = (text) => schirm.filter({ hasText: text }).waitFor().catch(async () => {
    throw new Error(`Im Terminal steht nicht „${text}“, sondern: ${await s.locator('main').innerText()}`);
  });
  await start.click();
  await steht('Bereit');
  if (!(await schirm.innerText()).replace(/\s/g, '').includes('Unterricht')) throw new Error(`Das Terminal startet im falschen Ordner: ${await schirm.innerText()}`);
  await s.keyboard.type('Hallo');
  await s.keyboard.press('Enter');
  await steht('Gelesen');
  const wieder = s.getByRole('button', { name: 'Wieder starten' });
  await wieder.waitFor();
  if (!existsSync(path.join(daten, 'Englisch-Werkstatt/Unterricht/CLAUDE.md'))) throw new Error('Der Lernordner fehlt.');
  console.log('Terminal in Ordnung.');

  if (fehler.length) throw new Error(fehler.join('\n'));
  // Schließen, während ein Terminal läuft: Das Programm muss sich sauber beenden. Auf dem Mac bleibt es ohne Fenster offen.
  if (process.platform !== 'darwin') {
    await wieder.click();
    await steht('Bereit');
    const ende = new Promise((ok) => p.once('exit', (code, signal) => ok(code ?? signal)));
    await s.evaluate(() => window.close()).catch(() => {});
    const code = await Promise.race([ende, new Promise((ok) => setTimeout(ok, 15_000, 'gar nicht'))]);
    if (code !== 0) throw new Error(`Schließen bei laufendem Terminal: Das Programm endete mit ${code}.`);
    console.log('Schließen in Ordnung.');
  }
} finally {
  await browser?.close().catch(() => {});
  p.removeAllListeners('exit');
  p.kill();
  await new Promise((r) => setTimeout(r, 1500));
  rmSync(daten, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
process.exit(0);
