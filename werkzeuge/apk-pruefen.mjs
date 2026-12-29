// Prüft die Android-App in einem laufenden Emulator oder auf einem angeschlossenen Handy: node werkzeuge/apk-pruefen.mjs <debug.apk> [Bilderordner]
// Braucht die Fassung aus assembleDebug, denn nur dort lässt Android einen Blick in die Oberfläche zu.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { leererStand, standSchema } from '../src/kern/stand.ts';
import { aufschliessen, neuerCode, verschliessen } from '../src/kern/umschlag.ts';

const [apk, bilder = 'ausgabe/android-bilder'] = process.argv.slice(2);
if (!apk) throw new Error('Welche APK?');
const APP = 'de.englischwerkstatt.app';
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 50e6 }).trim();
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
async function bis(was, fn, ms = 60_000) {
  const ende = Date.now() + ms;
  for (;;) {
    const r = await Promise.resolve().then(fn).catch(() => undefined);
    if (r) return r;
    if (Date.now() > ende) throw new Error(`Zeit abgelaufen: ${was}`);
    await warte(500);
  }
}
mkdirSync(bilder, { recursive: true });
const bild = (name) => writeFileSync(path.join(bilder, `${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 50e6 }));

adb('install', '-r', apk);
adb('shell', 'pm', 'grant', APP, 'android.permission.RECORD_AUDIO');
adb('shell', 'am', 'start', '-W', '-n', `${APP}/.MainActivity`);
const pid = await bis('App startet', () => adb('shell', 'pidof', APP));
await bis('Verbindung zur Oberfläche', () => adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`));
const ziel = await bis('Oberfläche', async () => (await (await fetch('http://127.0.0.1:9333/json')).json()).find((z) => z.type === 'page'), 120_000);
const ws = new WebSocket(ziel.webSocketDebuggerUrl.replace(/^ws:\/\/[^/]*/, 'ws://127.0.0.1:9333'));
await new Promise((ok, nein) => { ws.onopen = ok; ws.onerror = () => nein(new Error('Keine Verbindung zur Oberfläche.')); });
let nummer = 0;
const offen = new Map();
const fehler = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') fehler.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  offen.get(m.id)?.(m);
  offen.delete(m.id);
};
const senden = (method, params = {}) => new Promise((ok) => { offen.set(++nummer, ok); ws.send(JSON.stringify({ id: nummer, method, params })); });
/** Führt eine Funktion in der App aus */
const drin = async (fn, ...a) => {
  const m = await senden('Runtime.evaluate', { awaitPromise: true, returnByValue: true, userGesture: true, expression: `(${fn})(...${JSON.stringify(a)})` });
  const f = m.error?.message ?? m.result.exceptionDetails?.exception?.description;
  if (f) throw new Error(f);
  return m.result.result.value;
};
await senden('Runtime.enable');
const klick = (text) => bis(`Knopf „${text}“`, () => drin((t) => { const k = [...document.querySelectorAll('button, a')].find((x) => x.innerText.trim().startsWith(t) && !x.disabled); k?.click(); return !!k; }, text));
const steht = (text, ms) => bis(`Text „${text}“`, () => drin((t) => document.body.innerText.includes(t), text), ms);
const gehe = (weg) => drin((w) => { location.hash = `#/${w}`; return true; }, weg);
const gut = (bedingung, was) => { if (!bedingung) throw new Error(was); console.log(`In Ordnung: ${was}`); };

/** Dunkelster Wert in der Statusleiste, 0 bis 255. Auf hellem Grund müssen Uhr und Akku dunkel sein. */
const dunkelstes = () => drin(async (b64) => {
  const b = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
  const f = new OffscreenCanvas(b.width, 100).getContext('2d');
  f.drawImage(b, 0, 0);
  const d = f.getImageData(0, 0, b.width, 100).data;
  let m = 255;
  for (let i = 0; i < d.length; i += 4) m = Math.min(m, Math.max(d[i], d[i + 1], d[i + 2]));
  return m;
}, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 50e6 }).toString('base64'));

await steht('Los geht’s');
const seit = Date.now();
await bis('Uhr und Akku sind lesbar', async () => (await dunkelstes()) < 160, 90_000);
gut(true, `Uhr und Akku sind lesbar (nach ${Math.round((Date.now() - seit) / 1000)} s, beim ersten Start richtet der Emulator seine Leiste noch ein)`);
bild('1-start');
await klick('Los geht’s');
await klick('Weiter');
await klick('Ganz von vorn');
await steht('Fahrplan für heute');
await warte(2000);
bild('2-heute');
gut((await drin(() => `${document.documentElement.dataset.geraet} ${isSecureContext} ${location.origin}`)) === 'android true https://localhost', 'Die App erkennt Android und läuft abgesichert');
console.log(`WebView: ${await drin(() => /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1])}, Rand oben: ${await drin(() => getComputedStyle(document.body).paddingTop)}`);

await gehe('lektion/a1-01/dialog');
await klick('Dialog abspielen');
await bis('Ton spielt', () => drin(() => !!document.querySelector('.stumm li.spielt')));
gut((await drin(async () => (await (await fetch('./laute/laute.onnx')).arrayBuffer()).byteLength)) > 50e6, 'Ton spielt, und das Aussprachemodell lässt sich lesen');
bild('3-dialog');

// Zurück-Taste: erst durch die Seiten, dann bleibt die App im Hintergrund am Leben.
await gehe('kurs');
await steht('Ankommen');
await warte(1000);
bild('4-kurs');
gut((await dunkelstes()) < 160, 'Uhr und Akku bleiben beim Blättern lesbar');
await gehe('fortschritt');
await warte(500);
adb('shell', 'input', 'keyevent', '4');
await bis('Zurück', () => drin(() => location.hash === '#/kurs'));
gut(true, 'Die Zurück-Taste führt auf die vorige Seite');

const plugins = await drin(async () => {
  const p = window.Capacitor.Plugins;
  return { hoeren: await p.SpeechRecognition.available(), sprachen: (await p.TextToSpeech.getSupportedLanguages().catch((e) => ({ languages: [String(e.message ?? e)] }))).languages.length };
});
gut(typeof plugins.hoeren.available === 'boolean', `Spracherkennung und Vorlesen antworten (${JSON.stringify(plugins)}; ob sie wirklich gehen, hängt vom Handy ab)`);

// Abgleich im WLAN: Dieser Rechner spielt den PC. Vom Emulator aus heißt er 10.0.2.2.
const code = neuerCode();
let gekommen;
const pc = createServer(async (q, r) => {
  let t = '';
  for await (const x of q.setEncoding('utf8')) t += x;
  gekommen = standSchema.parse(JSON.parse(await aufschliessen(t, code, 'hin')));
  const antwort = { ...leererStand(), schritte: { 'a1-01/test': { prozent: 95, zeit: Date.now() } } };
  r.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end(await verschliessen(JSON.stringify(antwort), code, 'zurueck'));
}).listen(47_110);
await gehe('einstellungen/abgleich');
await bis('Felder für den Abgleich', () => drin((werte) => Object.entries(werte).every(([platz, w]) => {
  const feld = document.querySelector(`input[placeholder="${platz}"]`);
  if (!feld) return false;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(feld, w);
  return feld.dispatchEvent(new Event('input', { bubbles: true }));
}), { '192.168.178.20': '10.0.2.2', 'ABCDE-12345': code }));
await warte(300);
bild('5-abgleich');
await klick('Abgleichen');
await bis('Antwort vom PC', () => gekommen, 40_000);
await gehe('kurs/a1');
await gehe('lektion/a1-01');
await steht('95', 15_000);
pc.close();
pc.closeAllConnections();
gut(true, 'Der Abgleich im WLAN geht hin und zurück');

// Fremde Seiten öffnen im Browser, die App bleibt stehen.
await drin(() => { window.open('https://example.com/', '_blank', 'noopener'); return true; });
await warte(3000);
gut((await drin(() => location.origin)) === 'https://localhost', 'Fremde Seiten ersetzen die App nicht');
const vorn = adb('shell', 'dumpsys', 'activity', 'activities').split('\n').find((z) => /ResumedActivity/.test(z)) ?? '';
console.log(`Danach vorn: ${vorn.trim()}`);
bild('6-fremde-seite');

// Beenden und neu öffnen: Der Lernstand ist noch da.
ws.close();
adb('shell', 'am', 'force-stop', APP);
adb('shell', 'am', 'start', '-W', '-n', `${APP}/.MainActivity`);
const neu = await bis('Neustart', () => adb('shell', 'pidof', APP));
adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${neu}`);
const z2 = await bis('Oberfläche nach dem Neustart', async () => (await (await fetch('http://127.0.0.1:9333/json')).json()).find((z) => z.type === 'page'), 60_000);
const ws2 = new WebSocket(z2.webSocketDebuggerUrl.replace(/^ws:\/\/[^/]*/, 'ws://127.0.0.1:9333'));
await new Promise((ok) => { ws2.onopen = ok; });
const text = await bis('Startseite nach dem Neustart', () => new Promise((ok) => {
  ws2.onmessage = (e) => { const t = JSON.parse(e.data).result?.result?.value ?? ''; ok(/Fahrplan|Los geht/.test(t) && t); };
  ws2.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: 'document.body.innerText' } }));
}));
gut(text.includes('Fahrplan'), 'Der Lernstand übersteht einen Neustart');
await warte(1000);
bild('7-neustart');
if (fehler.length) throw new Error(fehler.join('\n'));
console.log('Android-App in Ordnung.');
process.exit(0);
