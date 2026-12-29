import { BrowserWindow, net, session } from 'electron';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';

/*
 * Gemeinsames für KI-Modelle, die auf diesem Rechner laufen (Spracherkennung und Stimme). Die Modelle kommen einmalig auf Wunsch
 * von Hugging Face, danach geht nichts mehr ins Netz. Gerechnet wird mit ONNX Runtime als WebAssembly in einem unsichtbaren Fenster, das
 * nur bekommt, was `holen` ihm gibt. Die Fassung für Node.js scheidet aus: Sie meldet Nutzungsdaten an Microsoft.
 */

export interface Modell {
  adresse: string;
  groesse: number;
  sha256: string;
}

export const RECHENFENSTER = ['hoeren', 'stimme'] as const;
export type Rechenart = (typeof RECHENFENSTER)[number];

export const ausDemNetz = (adresse: string, signal: AbortSignal): Promise<Response> => net.fetch(adresse, { signal, credentials: 'omit' });

/** Lädt eine Datei mit bekannter Größe und Prüfsumme. Erst wenn beides stimmt, bekommt sie ihren Namen. */
export async function geprueftLaden(m: Modell, ziel: string, holen: (adresse: string, signal: AbortSignal) => Promise<Response>, signal: AbortSignal, fortschritt: (anteil: number) => void): Promise<void> {
  const teil = `${ziel}.teil`;
  await mkdir(path.dirname(ziel), { recursive: true });
  try {
    const a = await holen(m.adresse, signal).catch(() => {
      signal.throwIfAborted();
      throw new Error('Keine Verbindung zu Hugging Face. Bitte später noch einmal versuchen.');
    });
    if (!a.ok || !a.body) throw new Error(`Hugging Face antwortet mit Fehler ${a.status}. Bitte später noch einmal versuchen.`);
    const h = createHash('sha256');
    let da = 0;
    let gemeldet = 0;
    const datei = createWriteStream(teil);
    const kaputt = new Promise<never>((_ok, nein) => datei.once('error', (f: NodeJS.ErrnoException) => nein(new Error(f.code === 'ENOSPC' ? 'Auf der Festplatte ist nicht genug Platz.' : `Das Modell lässt sich nicht speichern (${f.code ?? f.message}).`))));
    kaputt.catch(() => undefined);
    try {
      for await (const stueck of a.body as unknown as AsyncIterable<Uint8Array>) {
        signal.throwIfAborted();
        da += stueck.byteLength;
        if (da > m.groesse) break;
        h.update(stueck);
        if (!datei.write(stueck)) await Promise.race([new Promise((ok) => datei.once('drain', ok)), kaputt]);
        if (da - gemeldet > m.groesse / 200) fortschritt((gemeldet = da) / m.groesse);
      }
    } finally {
      await Promise.race([new Promise<void>((ok) => datei.end(() => ok())), kaputt]);
    }
    signal.throwIfAborted();
    if (da !== m.groesse || h.digest('hex') !== m.sha256) throw new Error('Die geladene Datei stimmt nicht mit der erwarteten überein und wurde verworfen. Bitte noch einmal versuchen.');
    await rename(teil, ziel);
  } finally {
    await rm(teil, { force: true });
  }
}

/** Immer nur eine Sache zur Zeit, und jede lässt sich abbrechen */
export class Allein {
  private abbruch: AbortController | null = null;

  constructor(private readonly belegt: string) {}

  async tun<T>(was: (s: AbortSignal) => Promise<T>): Promise<T> {
    this.pruefen();
    this.abbruch = new AbortController();
    const { signal } = this.abbruch;
    try {
      return await was(signal);
    } catch (f) {
      throw signal.aborted ? new Error('Abgebrochen.') : f;
    } finally {
      this.abbruch = null;
    }
  }

  pruefen(): void {
    if (this.abbruch) throw new Error(this.belegt);
  }

  abbrechen(): void {
    this.abbruch?.abort();
  }
}

export interface Teil {
  daten: Uint8Array | ReadableStream;
  typ: string;
  laenge?: number;
}
const quellen = new Map<Rechenart, (pfad: string) => Teil | null>();

/** Antwortet dem Rechenfenster. Alles, was hier nicht steht, gibt es für das Fenster nicht. */
async function ausliefern(art: Rechenart, laufzeit: string, req: Request): Promise<Response> {
  const { host, pathname } = new URL(req.url);
  const antwort = (daten: BodyInit | null, typ: string, laenge?: number) => new Response(daten, {
    headers: {
      'Content-Type': typ, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(laenge ? { 'Content-Length': String(laenge) } : {}),
      // Beides zusammen schottet die Seite ab. Erst dann dürfen mehrere Prozessorkerne am selben Speicher rechnen.
      'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp',
      'Content-Security-Policy': "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'",
    },
  });
  if (host !== 'werk') return new Response(null, { status: 404 });
  if (pathname === '/') return antwort('<!DOCTYPE html><html lang="de"><meta charset="utf-8"><title>Rechnen</title><script type="module" src="/arbeit.js"></script></html>', 'text/html; charset=utf-8');
  const eigenes = quellen.get(art)?.(pathname);
  if (eigenes) return antwort(eigenes.daten as BodyInit, eigenes.typ, eigenes.laenge);
  const datei = { '/arbeit.js': `${art}.js`, '/ort.mjs': 'ort.mjs', '/ort-wasm-simd-threaded.mjs': 'ort-wasm-simd-threaded.mjs', '/ort-wasm-simd-threaded.wasm': 'ort-wasm-simd-threaded.wasm' }[pathname];
  if (!datei) return new Response(null, { status: 404 });
  return antwort(new Uint8Array(await readFile(path.join(laufzeit, 'rechnen', datei))), datei.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
}

/** Öffnet ein unsichtbares Fenster, in dem `src/<art>/arbeit.ts` läuft. Netz und Programm sind von dort nicht erreichbar. */
export function rechenfenster(art: Rechenart, laufzeit: string, holen: (pfad: string) => Teil | null): BrowserWindow {
  const s = session.fromPartition(art, { cache: false });
  if (!quellen.has(art)) {
    s.protocol.handle(art, (r) => ausliefern(art, laufzeit, r));
    s.webRequest.onBeforeRequest((d, weiter) => weiter({ cancel: !d.url.startsWith(`${art}://werk/`) }));
    s.setPermissionRequestHandler((_w, _r, antwort) => antwort(false));
    s.setPermissionCheckHandler(() => false);
  }
  quellen.set(art, holen);
  return new BrowserWindow({ show: false, width: 400, height: 300, webPreferences: { session: s, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false } });
}
