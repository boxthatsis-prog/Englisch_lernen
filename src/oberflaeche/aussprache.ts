import type { Antwort, Auftrag } from '../laute/arbeit.ts';
import type { Lautwert } from '../laute/gop.ts';
import { beurteilbar, urteilen, type Ausspracheurteil } from '../laute/regeln.ts';
import { verzeichnis } from './ton.ts';

/* Verbindung zum Rechenhelfer, der die Aussprache bewertet */

let helfer: Worker | null = null;
let nr = 0;
const offen = new Map<number, { ok: (a: Antwort) => void; nein: (f: Error) => void; anteil?: (n: number) => void }>();
type OhneNr<T> = T extends unknown ? Omit<T, 'nr'> : never;

function senden(a: OhneNr<Auftrag>, anteil?: (n: number) => void): Promise<Antwort> {
  if (!helfer) {
    helfer = new Worker(new URL('../laute/arbeit.ts', import.meta.url), { type: 'module' });
    helfer.onmessage = ({ data }: MessageEvent<Antwort>) => {
      const o = offen.get(data.nr);
      if ('anteil' in data) return o?.anteil?.(data.anteil);
      offen.delete(data.nr);
      if ('fehler' in data) o?.nein(new Error(data.fehler));
      else o?.ok(data);
    };
    helfer.onerror = () => {
      for (const o of offen.values()) o.nein(new Error('Die Aussprachebewertung ist abgebrochen. Vielleicht reicht der Arbeitsspeicher nicht.'));
      offen.clear();
      helfer?.terminate();
      helfer = null;
      bereit = null;
    };
  }
  const n = ++nr;
  return new Promise((ok, nein) => {
    offen.set(n, { ok, nein, ...(anteil ? { anteil } : {}) });
    helfer!.postMessage({ ...a, nr: n });
  });
}

let bereit: Promise<void> | null = null;
/** Lädt das Modell. Am Handy kommt es beim ersten Mal aus dem Netz, danach liegt es auf dem Gerät. */
export function ausspracheLaden(anteil?: (n: number) => void): Promise<void> {
  bereit ??= senden({ art: 'laden', adresse: new URL('laute/laute.onnx', document.baseURI).href }, anteil).then(() => undefined);
  bereit.catch(() => (bereit = null));
  return bereit;
}

/** Null heißt: Der Text ist zu kurz oder hat keine Lautangaben. Dann vergleicht der Lernende selbst. */
export async function ausspracheBewerten(ton: Float32Array, text: string, lektion: string): Promise<(Ausspracheurteil & { werte: Lautwert[] }) | null> {
  const worte = (await verzeichnis(lektion))?.laute[text];
  if (!worte || !beurteilbar(worte)) return null;
  await ausspracheLaden();
  const laute = worte.flatMap(([, l]) => l.split(' ').filter(Boolean));
  const a = await senden({ art: 'bewerten', ton, laute });
  const werte = 'werte' in a ? a.werte : [];
  return { ...urteilen(worte, werte), werte };
}
