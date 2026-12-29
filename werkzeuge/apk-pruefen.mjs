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
const zielSdk = Number(/targetSdk=(\d+)/.exec(adb('shell', 'dumpsys', 'package', APP))?.[1]);
if (!(zielSdk > 0 && zielSdk <= 36)) throw new Error(`targetSdk ist ${zielSdk}. Ab 37 sperrt Android 17 den Abgleich im WLAN.`);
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

/** Was wirklich auf dem Schirm ist, nicht nur im Speicher: Zeilen von oben als Farbwerte */
const schirm = () => {
  const r = execFileSync('adb', ['exec-out', 'screencap'], { maxBuffer: 50e6 });
  const [breit, hoch] = [r.readUInt32LE(0), r.readUInt32LE(4)];
  const p = r.subarray(r.length - breit * hoch * 4);
  return { breit, hoch, irgendwo: (von, bis, fn) => { for (let i = von * breit * 4; i < bis * breit * 4; i += 4) if (fn(p[i], p[i + 1], p[i + 2])) return true; return false; } };
};
/** Auf hellem Grund müssen Uhr und Akku dunkel sein. */
const uhrLesbar = () => schirm().irgendwo(0, 100, (r, g, b) => Math.max(r, g, b) < 160);
/** Der gelbe Knopf auf der Anzeigetafel der Startseite */
const tafelDa = () => { const s = schirm(); return s.irgendwo(100, s.hoch, (r, g, b) => r > 240 && g > 190 && g < 225 && b < 90); };

await steht('Los geht’s');
const seit = Date.now();
await bis('Uhr und Akku sind lesbar', uhrLesbar, 90_000);
gut(true, `Uhr und Akku sind lesbar (nach ${Math.round((Date.now() - seit) / 1000)} s, beim ersten Start richtet der Emulator seine Leiste noch ein)`);
bild('1-start');
await klick('Los geht’s');
await klick('Weiter');
await klick('Ganz von vorn');
await steht('Fahrplan für heute');
await bis('Startseite auf dem Schirm', tafelDa);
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
gut(uhrLesbar(), 'Uhr und Akku bleiben beim Blättern lesbar');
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

// KI am Handy: Modell und Denkaufwand sind wählbar und bleiben nach einem Neustart.
await gehe('einstellungen/ki');
const wahl = `(() => { const f = (n) => [...document.querySelectorAll('label.feld')].find((x) => x.firstChild.textContent === n)?.querySelector('select'); return { modell: f('Modell'), aufwand: f('Denkaufwand') }; })()`;
const stellen = (name, wert) => bis(`${name} ${wert}`, () => drin((w, n, v) => {
  const f = (0, eval)(w)[n];
  if (![...(f?.options ?? [])].some((o) => o.value === v)) return false;
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(f, v);
  return f.dispatchEvent(new Event('change', { bubbles: true }));
}, wahl, name, wert));
await stellen('modell', 'claude-sonnet-5-6');
await stellen('aufwand', 'high');
await warte(800);
const gewaehlt = await drin((w) => { const f = (0, eval)(w); f.modell.scrollIntoView({ block: 'center' }); return `${f.modell.value} ${f.aufwand.value}`; }, wahl);
gut(gewaehlt === 'claude-sonnet-5-6 high', `Modell und Denkaufwand sind in der App wählbar (${gewaehlt})`);
await warte(1000);
bild('8-modell-und-denkaufwand');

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
const ab = Date.now();
await bis('Startseite nach dem Neustart auf dem Schirm', tafelDa);
console.log(`Auf dem Schirm ${((Date.now() - ab) / 1000).toFixed(1)} s später (der Emulator zeichnet ohne Grafikkarte)`);
bild('7-neustart');
const danach = await bis('Wahl nach dem Neustart', () => new Promise((ok) => {
  ws2.onmessage = (e) => ok(JSON.parse(e.data).result?.result?.value);
  ws2.send(JSON.stringify({ id: 2, method: 'Runtime.evaluate', params: { expression: `location.hash = '#/einstellungen/ki'; (() => { const f = ${wahl}; return f.modell && f.aufwand ? f.modell.value + ' ' + f.aufwand.value : ''; })()` } }));
}));
gut(danach === 'claude-sonnet-5-6 high', `Die Wahl übersteht einen Neustart (${danach})`);
if (fehler.length) throw new Error(fehler.join('\n'));
console.log('Android-App in Ordnung.');
process.exit(0);
