import * as ort from 'onnxruntime-web/wasm';
import { abschnitte, groesster, RATE, woerterLesen, zuText } from './klang.ts';

/*
 * Läuft im unsichtbaren Fenster der Spracherkennung (src/main/sprache.ts), ohne Netz und ohne Zugriff auf das Programm.
 * Rechenweg für Parakeet TDT nach https://github.com/istupakov/onnx-asr (MIT-Lizenz), eigene Fassung.
 */

type Sitzung = ort.InferenceSession;
let da: { klang: Sitzung; hoeren: Sitzung; schreiben: Sitzung; woerter: string[]; leer: number } | null = null;

const holen = async (pfad: string) => {
  const a = await fetch(pfad);
  if (!a.ok) throw new Error(`${pfad} fehlt`);
  return a;
};
const sitzung = async (pfad: string) => ort.InferenceSession.create(new Uint8Array(await (await holen(pfad)).arrayBuffer()), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });

async function starten(faeden: number): Promise<void> {
  ort.env.wasm.wasmPaths = `${location.origin}/`;
  // Mehrere Fäden erlaubt der Browser nur einer abgeschotteten Seite.
  ort.env.wasm.numThreads = crossOriginIsolated ? faeden : 1;
  const woerter = woerterLesen(await (await holen('/woerter')).text());
  da = { klang: await sitzung('/klang'), hoeren: await sitzung('/hoeren'), schreiben: await sitzung('/schreiben'), woerter, leer: woerter.indexOf('<blk>') };
  // Die erste Rechnung dauert am längsten. Sie läuft hier mit Stille, nicht erst beim ersten Satz.
  await aufschreiben(new Float32Array(16_000));
}

/** Gedächtnis des Schreibers: zwei Lagen mit je 640 Werten */
const leeresGedaechtnis = () => new ort.Tensor('float32', new Float32Array(2 * 640), [2, 1, 640]);
/** So viele Wortteile dürfen auf denselben Augenblick fallen. */
const JE_AUGENBLICK = 10;

async function aufschreiben(ton: Float32Array): Promise<string> {
  const { klang, hoeren, schreiben, woerter, leer } = da!;
  const k = await klang.run({ waveforms: new ort.Tensor('float32', ton, [1, ton.length]), waveforms_lens: new ort.Tensor('int64', BigInt64Array.of(BigInt(ton.length)), [1]) });
  const h = await hoeren.run({ audio_signal: k.features!, length: k.features_lens! });
  const gehoert = h[hoeren.outputNames[0]!]!;
  const [, breite, laenge] = gehoert.dims as [number, number, number];
  const ende = Math.min(laenge, Number((h[hoeren.outputNames[1]!]!.data as BigInt64Array)[0]));
  let [g1, g2] = [leeresGedaechtnis(), leeresGedaechtnis()];
  let letztes = leer;
  const text: string[] = [];
  for (let t = 0, hier = 0; t < ende; ) {
    const jetzt = new Float32Array(breite);
    for (let i = 0; i < breite; i++) jetzt[i] = (gehoert.data as Float32Array)[i * laenge + t]!;
    const r = await schreiben.run({
      encoder_outputs: new ort.Tensor('float32', jetzt, [1, breite, 1]), targets: new ort.Tensor('int32', Int32Array.of(letztes), [1, 1]), target_length: new ort.Tensor('int32', Int32Array.of(1), [1]),
      input_states_1: g1, input_states_2: g2,
    });
    // Vorn stehen die Wortteile, dahinter, wie weit es bis zum nächsten Augenblick geht.
    const werte = r.outputs!.data as Float32Array;
    const teil = groesster(werte, 0, woerter.length);
    const weiter = groesster(werte, woerter.length, werte.length) - woerter.length;
    if (teil !== leer) {
      [g1, g2] = [r.output_states_1 as typeof g1, r.output_states_2 as typeof g2];
      letztes = teil;
      text.push(woerter[teil] ?? '');
    }
    if (weiter || teil === leer || ++hier >= JE_AUGENBLICK) {
      t += weiter || 1;
      hier = 0;
    }
  }
  return zuText(text);
}

/** Bricht der Ton gleich nach dem letzten Wort ab, dichtet das Modell gern ein „and“ dazu. Stille am Ende verhindert das. */
const NACHLAUF = 0.8 * RATE;

async function erkennen(): Promise<string> {
  const eingabe = new Float32Array(await (await holen('/eingabe')).arrayBuffer());
  const ton = new Float32Array(eingabe.length + NACHLAUF);
  ton.set(eingabe);
  const teile: string[] = [];
  for (const a of abschnitte(ton)) teile.push(await aufschreiben(a));
  return teile.filter(Boolean).join(' ');
}

Object.assign(globalThis, { starten, erkennen });
