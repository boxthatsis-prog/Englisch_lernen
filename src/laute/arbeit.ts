import * as ort from 'onnxruntime-web/wasm';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { bewerten, type Lautwert } from './gop.ts';

/* Läuft im Hintergrund, damit die Oberfläche beim Rechnen nicht hängt. Die Aufnahme verlässt das Gerät nicht. */

export type Auftrag = { nr: number; art: 'laden'; adresse: string } | { nr: number; art: 'bewerten'; ton: Float32Array; laute: string[] };
export type Antwort = { nr: number; anteil: number } | { nr: number; werte: Lautwert[] } | { nr: number; fertig: true } | { nr: number; fehler: string };

ort.env.wasm.wasmPaths = { wasm };
// Mehrere Kerne gehen nur auf einer abgeschotteten Seite. Einer bleibt frei für die Oberfläche.
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency - 1)) : 1;
let sitzung: Promise<ort.InferenceSession> | null = null;
const senden = (a: Antwort) => self.postMessage(a);

const FACH = 'aussprache-1';
async function modell(adresse: string, beiAnteil: (n: number) => void): Promise<Uint8Array> {
  const fach = await self.caches?.open(FACH).catch(() => null);
  const da = await fach?.match(adresse);
  if (da) return new Uint8Array(await da.arrayBuffer());
  const r = await fetch(adresse);
  if (!r.ok || !r.body) throw new Error('Das Modell für die Aussprache ließ sich nicht laden. Prüf die Internetverbindung.');
  const gesamt = Number(r.headers.get('content-length')) || 63_027_496;
  const teile: Uint8Array[] = [];
  let n = 0;
  const leser = r.body.getReader();
  for (let t; !(t = await leser.read()).done; ) {
    teile.push(t.value);
    n += t.value.length;
    beiAnteil(Math.min(1, n / gesamt));
  }
  const ganz = new Uint8Array(n);
  let o = 0;
  for (const t of teile) {
    ganz.set(t, o);
    o += t.length;
  }
  // In den Apps für PC und Android liegt das Modell schon auf dem Gerät.
  if (adresse.startsWith('http') && new URL(adresse).hostname !== 'localhost') await fach?.put(adresse, new Response(ganz)).catch(() => undefined);
  return ganz;
}

const annehmen = async ({ data: a }: MessageEvent<Auftrag>) => {
  try {
    if (a.art === 'laden') {
      sitzung ??= modell(a.adresse, (anteil) => senden({ nr: a.nr, anteil })).then((m) => ort.InferenceSession.create(m, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }));
      sitzung.catch(() => (sitzung = null));
      await sitzung;
      return senden({ nr: a.nr, fertig: true });
    }
    if (!sitzung) throw new Error('Das Modell für die Aussprache ist nicht geladen.');
    const { ton } = a;
    let summe = 0;
    for (const x of ton) summe += x;
    const mittel = summe / ton.length;
    let quadrat = 0;
    for (const x of ton) quadrat += (x - mittel) ** 2;
    const teiler = Math.sqrt(quadrat / ton.length + 1e-7);
    const r = await (await sitzung).run({ ton: new ort.Tensor('float32', ton.map((x) => (x - mittel) / teiler), [1, ton.length]) });
    const aus = Object.values(r)[0]!;
    senden({ nr: a.nr, werte: bewerten(aus.data as Float32Array, aus.dims[1]!, aus.dims[2]!, a.laute) });
  } catch (f) {
    senden({ nr: a.nr, fehler: f instanceof Error ? f.message : String(f) });
  }
};
// onnxruntime startet für jeden weiteren Kern dieselbe Datei noch einmal, unter diesem Namen. Dort gehören die Nachrichten ihm.
if (!self.name.startsWith('em-pthread')) self.onmessage = (e) => void annehmen(e);
