import * as ort from 'onnxruntime-web/wasm';
import { stuecklisteLesen, zerlegen, type Stueckliste } from './woerter.ts';

/*
 * Läuft im unsichtbaren Fenster der Stimme (src/main/sprache.ts), ohne Netz und ohne Zugriff auf das Programm.
 * Rechenweg für Pocket TTS von Kyutai nach https://github.com/kyutai-labs/pocket-tts (MIT-Lizenz), eigene Fassung. Ein Schritt ergibt
 * 80 ms Ton. Deshalb geht der Anfang eines Satzes schon hinaus, während der Rest noch entsteht.
 */

type Sitzung = ort.InferenceSession;
type Zustand = Record<string, ort.Tensor>;
let da: { lesen: Sitzung; denken: Sitzung; formen: Sitzung; ton: Sitzung; woerter: Stueckliste; stimmen: Record<string, Zustand> } | null = null;

/** So viele Schritte passen ins Gedächtnis des Modells: rund 160 für die Stimme, dazu der Satz. Vorgesehen sind 1000, aber alles wird bei jedem Schritt kopiert. */
const PLATZ = 448;
/** Weniger klingt gleichmäßiger, mehr lebhafter. 0,3 ist die Vorgabe von Kyutai. */
const TEMPERATUR = 0.3;
/** Darüber meldet das Modell das Ende des Satzes. */
const ENDE = -4;
const BREITE = 32;
/** Tonwerte je Schritt */
const SCHRITT = 1920;
/** Leiser als das ist Stille. */
const STILLE = 0.01;
/** So viele stille Schritte (0,8 s) sind das Ende, auch wenn das Modell es nicht merkt. */
const PAUSE = 10;
/** In kurzen Sätzen misslingt etwa jeder zehnte: Das Modell schweigt oder findet kein Ende. Dann beginnt es von vorn. */
const VERSUCHE = 4;
/** Tonstücke in Schritten: erst kurz, damit schnell etwas zu hören ist, dann länger, weil das weniger Arbeit macht */
const STUECKE = [3, 5, 8];

const holen = async (pfad: string): Promise<Uint8Array> => {
  const a = await fetch(pfad);
  if (!a.ok) throw new Error(`${pfad} fehlt`);
  return new Uint8Array(await a.arrayBuffer());
};
const sitzung = async (daten: Uint8Array): Promise<Sitzung> => ort.InferenceSession.create(daten, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
const zahlen = (werte: Float32Array, form: number[]) => new ort.Tensor('float32', werte, form);
const NICHTS = { klang: zahlen(new Float32Array(0), [1, 0, BREITE]), text: zahlen(new Float32Array(0), [1, 0, 1024]) };

/** Verkleinert das Gedächtnis: Das Maß [1, 1000, 16, 64] steht mehrfach in der Datei, 448 ist darin genauso lang wie 1000. */
function kuerzen(d: Uint8Array): Uint8Array {
  const muster = [0x0a, 0x02, 0x08, 0x01, 0x0a, 0x03, 0x08, 0xe8, 0x07, 0x0a, 0x02, 0x08, 0x10, 0x0a, 0x02, 0x08, 0x40];
  let gefunden = 0;
  for (let i = d.indexOf(0xe8); i >= 0; i = d.indexOf(0xe8, i + 1)) {
    if (!muster.every((b, n) => d[i - 7 + n] === b)) continue;
    d[i] = (PLATZ & 127) | 128;
    d[i + 1] = PLATZ >> 7;
    gefunden++;
  }
  if (gefunden < 12) throw new Error('Das Stimmmodell hat einen anderen Aufbau als erwartet');
  return d;
}

/** Leerer Anfangszustand. Aufbau und Größe stehen im Modell. */
function leer(s: Sitzung, unbelegt: number): Zustand {
  return Object.fromEntries(s.inputMetadata.flatMap((m) => {
    if (!m.isTensor || !m.name.startsWith('state_')) return [];
    const form = m.shape as number[];
    const n = form.reduce((a, b) => a * b, 1);
    const t = m.type === 'bool' ? new ort.Tensor('bool', new Uint8Array(n).fill(1), form) : m.type === 'int64' ? new ort.Tensor('int64', new BigInt64Array(n), form) : zahlen(new Float32Array(n).fill(unbelegt), form);
    return [[m.name, t]];
  }));
}
const danach = (r: ort.InferenceSession.OnnxValueMapType): Zustand => Object.fromEntries(Object.entries(r).flatMap(([n, t]) => (n.startsWith('out_') ? [[n.slice(4), t as ort.Tensor]] : [])));

/** Liest die Stimme (safetensors): das Gedächtnis des Modells, nachdem es sie gehört hat. */
function stimmeLesen(d: Uint8Array, zustand: Zustand): Zustand {
  const kopf = Number(new DataView(d.buffer, d.byteOffset).getBigUint64(0, true));
  const teile = JSON.parse(new TextDecoder().decode(d.subarray(8, 8 + kopf))) as Record<string, { shape: number[]; data_offsets: [number, number] }>;
  const roh = (name: string) => d.slice(8 + kopf + teile[name]!.data_offsets[0], 8 + kopf + teile[name]!.data_offsets[1]).buffer;
  for (let i = 0; zustand[`state_${3 * i}`]; i++) {
    const name = `transformer.layers.${i}.self_attn`;
    const ziel = zustand[`state_${3 * i}`]!.data as Float32Array;
    const quelle = new Float32Array(roh(`${name}/cache`));
    const schritte = teile[`${name}/cache`]!.shape[2]!;
    const haelfte = schritte * 16 * 64;
    ziel.set(quelle.subarray(0, haelfte), 0);
    ziel.set(quelle.subarray(haelfte), PLATZ * 16 * 64);
    (zustand[`state_${3 * i + 2}`]!.data as BigInt64Array)[0] = BigInt(schritte);
  }
  return zustand;
}

async function starten(faeden: number): Promise<void> {
  ort.env.wasm.wasmPaths = `${location.origin}/`;
  ort.env.wasm.numThreads = crossOriginIsolated ? Math.min(4, faeden) : 1;
  const denken = await sitzung(kuerzen(await holen('/denken')));
  da = { denken, lesen: await sitzung(await holen('/lesen')), formen: await sitzung(await holen('/formen')), ton: await sitzung(await holen('/ton')), woerter: stuecklisteLesen(await holen('/woerter')), stimmen: { vera: stimmeLesen(await holen('/vera'), leer(denken, NaN)), charles: stimmeLesen(await holen('/charles'), leer(denken, NaN)) } };
}

/** Zufall mit der Verteilung, aus der das Modell den Ton formt */
const rauschen = () => Float32Array.from({ length: BREITE }, () => Math.sqrt(TEMPERATUR * -2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()));

/** So hat das Modell Text gelernt: ohne Anführungszeichen und Klammern, mit großem Anfang und Satzzeichen am Ende. */
function vorbereitet(text: string): string {
  const t = text.replace(/["“”„«»()[\]]/g, '').replace(/[‚‘’]/g, "'").replace(/\s*[–—]\s*/g, ', ').replace(/;/g, ',').replace(/\s+/g, ' ').trim();
  // Bei sehr kurzen Sätzen verschluckt das Modell sonst den Anfang oder den ganzen Satz.
  return t && (t.split(' ').length < 5 ? ' '.repeat(8) : '') + t[0]!.toUpperCase() + t.slice(1) + (/[\p{L}\p{N}]$/u.test(t) ? '.' : '');
}

/** Das Modell hält das Fenster beim Rechnen ganz besetzt. In dieser Lücke gehen fertige Stücke hinaus und neue Aufträge ein. */
const luft = () => new Promise<void>((ok) => setTimeout(ok));

/** Für jeden Schritt: Ist etwas zu hören? */
const pegel = (ton: Float32Array): boolean[] => Array.from({ length: ton.length / SCHRITT }, (_, i) => Math.sqrt(ton.subarray(i * SCHRITT, (i + 1) * SCHRITT).reduce((s, x) => s + x * x, 0) / SCHRITT) > STILLE);

/** Satz für Satz: Bekommt das Modell zwei auf einmal, hört es oft nach dem ersten auf. */
async function* sprechen(text: string, stimme: string, gilt: () => boolean): AsyncGenerator<Float32Array> {
  for (const { segment } of new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)) {
    const satz = vorbereitet(segment);
    if (/[\p{L}\p{N}]/u.test(satz)) yield* satzSprechen(satz, stimme, gilt);
  }
}

async function* satzSprechen(satz: string, stimme: string, gilt: () => boolean): AsyncGenerator<Float32Array> {
  const zeichen = satz.trim().length;
  // Ein kurzer Satz geht erst hinaus, wenn er gelungen ist. Ein langer beginnt, sobald etwas zu hören ist.
  const kurz = satz.startsWith(' ');
  const hoechstens = Math.ceil(kurz ? zeichen + 9 : zeichen * 1.3 + 20);
  for (let v = 1; gilt(); v++) {
    let teile: Float32Array[] = [];
    let laut = false;
    let schritte = 0;
    for await (const s of entwurf(satz, stimme, hoechstens, gilt)) {
      schritte += s.length / SCHRITT;
      teile.push(s);
      laut ||= pegel(s).includes(true);
      if (kurz) continue;
      if (laut) {
        yield* teile;
        teile = [];
      } else if (schritte >= PAUSE) break;
    }
    if (v < VERSUCHE && (!laut || (kurz && schritte >= hoechstens))) continue;
    if (laut) yield* teile;
    return;
  }
}

/** Ein Durchlauf des Modells. Der Zufall macht jeden etwas anders. */
async function* entwurf(satz: string, name: string, grenze: number, gilt: () => boolean): AsyncGenerator<Float32Array> {
  const { lesen, denken, formen, ton, woerter, stimmen } = da!;
  const stimme = stimmen[name] ?? stimmen.vera!;
  const nummern = zerlegen(satz, woerter);
  const nachklang = satz.trim().split(' ').length <= 4 ? 5 : 3;
  // Mehr passt nicht ins Gedächtnis.
  const hoechstens = Math.min(grenze, PLATZ - 162 - nummern.length);
  let gesprochen = false;
  let still = 0;
  let klangzustand = leer(ton, 0);
  let offen: Float32Array[] = [];
  let stueck = 0;
  const ausgeben = async (): Promise<Float32Array> => {
    const latent = new Float32Array(offen.length * BREITE);
    offen.forEach((x, i) => latent.set(x, i * BREITE));
    const r = await ton.run({ latent: zahlen(latent, [1, offen.length, BREITE]), ...klangzustand });
    klangzustand = danach(r);
    offen = [];
    stueck++;
    const klang = r.audio_frame!.data as Float32Array;
    for (const laut of pegel(klang)) {
      gesprochen ||= laut;
      still = laut ? 0 : still + 1;
    }
    return klang;
  };
  const text_embeddings = (await lesen.run({ token_ids: new ort.Tensor('int64', BigInt64Array.from(nummern, BigInt), [1, nummern.length]) })).embeddings!;
  let zustand = danach(await denken.run({ sequence: NICHTS.klang, text_embeddings, ...stimme }));
  let letzter = new Float32Array(BREITE).fill(NaN);
  let schluss = Infinity;
  for (let i = 0; i < hoechstens && gilt() && !(gesprochen && still >= PAUSE); i++) {
    const r = await denken.run({ sequence: zahlen(letzter, [1, 1, BREITE]), text_embeddings: NICHTS.text, ...zustand });
    zustand = danach(r);
    if (schluss === Infinity && (r.eos_logit!.data as Float32Array)[0]! > ENDE) schluss = i + nachklang;
    if (i >= schluss) break;
    const x = rauschen();
    const richtung = (await formen.run({ c: r.conditioning!, s: zahlen(Float32Array.of(0), [1, 1]), t: zahlen(Float32Array.of(1), [1, 1]), x: zahlen(x, [1, BREITE]) })).flow_dir!.data as Float32Array;
    letzter = x.map((w, n) => w + richtung[n]!);
    offen.push(letzter);
    if (offen.length >= (STUECKE[stueck] ?? STUECKE.at(-1)!)) {
      yield await ausgeben();
      await luft();
    }
  }
  if (offen.length && gilt()) yield await ausgeben();
}

/* ---------- Aufträge vom Programm ---------- */

interface Auftrag {
  stuecke: Float32Array[];
  fertig: boolean;
  fehler?: unknown;
  /** Gibt Bescheid, sobald sich etwas getan hat. */
  neues: Promise<void>;
}
const auftraege = new Map<string, Auftrag>();
let reihe: Promise<void> = Promise.resolve();

/** Liefert das n-te Stück eines Satzes, nach dem letzten `null`. Das erste Fragen gibt den Satz in Auftrag, Sätze entstehen nacheinander. */
async function stueck(text: string, n: number, stimme: string): Promise<Float32Array | null> {
  const auftrag = `${stimme}|${text}`;
  let a = auftraege.get(auftrag);
  if (!a) {
    let melden = () => undefined as void;
    const neu: Auftrag = { stuecke: [], fertig: false, neues: new Promise((ok) => (melden = ok)) };
    const bescheid = () => {
      const vorher = melden;
      neu.neues = new Promise((ok) => (melden = ok));
      vorher();
    };
    auftraege.set(auftrag, (a = neu));
    reihe = reihe.then(async () => {
      try {
        for await (const s of sprechen(text, stimme, () => auftraege.get(auftrag) === neu)) {
          neu.stuecke.push(s);
          bescheid();
          await luft();
        }
      } catch (f) {
        neu.fehler = f;
      }
      neu.fertig = true;
      bescheid();
    });
  }
  while (!a.stuecke[n] && !a.fertig) await a.neues;
  if (a.stuecke[n]) return a.stuecke[n];
  if (auftraege.get(auftrag) === a) auftraege.delete(auftrag);
  if (a.fehler) throw a.fehler;
  return null;
}

/** Der Satz wird nicht mehr gebraucht. */
const verwerfen = (text: string, stimme: string): void => void auftraege.delete(`${stimme}|${text}`);

Object.assign(globalThis, { starten, stueck, verwerfen });
