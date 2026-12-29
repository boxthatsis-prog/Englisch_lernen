import { ART, pc } from './geraet.ts';
import { lesen } from './zustand.ts';

/*
 * Alles, was zu hören ist. Jede Lektion hat eine Tondatei, in der die Aufnahmen hintereinander liegen, und ein Verzeichnis dazu.
 * Für Texte ohne Aufnahme (Antworten der KI, eigene Wörter) spricht das Gerät.
 */

interface Verzeichnis {
  /** [Text, Sprecher, Anfang, Länge] in Byte */
  clips: [string, string, number, number][];
  laute: Record<string, [string, string][]>;
  ipa: Record<string, string>;
}
interface Paket {
  v: Verzeichnis;
  daten: ArrayBuffer;
}
const pakete = new Map<string, Promise<Paket | null>>();
const verzeichnisse = new Map<string, Promise<Verzeichnis | null>>();
const basis = new URL('ton/', document.baseURI);

/** Null heißt: Für diese Lektion gibt es gerade keine Aufnahmen, zum Beispiel ohne Netz. */
export function verzeichnis(lektion: string): Promise<Verzeichnis | null> {
  let v = verzeichnisse.get(lektion);
  if (!v) {
    v = /^((a1|a2|b1|b2|bu)-\d\d|test-(a1|a2|b1|b2|bu))$/.test(lektion) ? fetch(new URL(`${lektion}.json`, basis)).then((r) => (r.ok ? (r.json() as Promise<Verzeichnis>) : null)).catch(() => null) : Promise.resolve(null);
    void v.then((x) => x ?? verzeichnisse.delete(lektion));
    verzeichnisse.set(lektion, v);
  }
  return v;
}
function paket(lektion: string): Promise<Paket | null> {
  let p = pakete.get(lektion);
  if (!p) {
    p = Promise.all([verzeichnis(lektion), fetch(new URL(`${lektion}.mp3`, basis)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)]).then(([v, daten]) => (v && daten ? { v, daten } : null));
    void p.then((x) => x ?? pakete.delete(lektion));
    pakete.set(lektion, p);
    // Nur die letzten Lektionen im Speicher halten
    if (pakete.size > 6) pakete.delete(pakete.keys().next().value!);
  }
  return p;
}
export const tonVorladen = (lektion: string): void => void paket(lektion);

let klang: AudioContext | null = null;
export function tonwerk(): AudioContext {
  klang ??= new AudioContext();
  if (klang.state !== 'running') void klang.resume();
  return klang;
}
// Browser erlauben Ton erst nach der ersten Berührung.
for (const e of ['pointerdown', 'keydown'] as const) addEventListener(e, () => tonwerk(), { capture: true, passive: true });

let lauf = 0;
let quelle: { stop: () => void } | null = null;
let aufhoeren: (() => void) | null = null;
export function still(): void {
  lauf++;
  quelle?.stop();
  quelle = null;
  aufhoeren?.();
  aufhoeren = null;
  speechSynthesisDa()?.cancel();
  if (ART === 'android') void import('@capacitor-community/text-to-speech').then(({ TextToSpeech }) => TextToSpeech.stop()).catch(() => undefined);
}
const speechSynthesisDa = () => ('speechSynthesis' in window ? window.speechSynthesis : null);

/** Langsamer, ohne dass die Stimme tiefer wird. Das kann nur das Audioelement, nicht die Tonquelle. */
async function abspielen(blob: Blob, tempo: number, ich: number): Promise<void> {
  const a = new Audio(URL.createObjectURL(blob));
  a.playbackRate = tempo;
  a.preservesPitch = true;
  await new Promise<void>((ok) => {
    aufhoeren = ok;
    quelle = { stop: () => a.pause() };
    a.onended = () => ok();
    a.onerror = () => ok();
    a.play().catch(() => ok());
  });
  URL.revokeObjectURL(a.src);
  if (ich === lauf) quelle = null;
}

const glatt = (t: string): string => t.trim().replace(/\s+/g, ' ');
async function clip(text: string, lektion: string, wer?: string): Promise<Blob | null> {
  const p = await paket(lektion);
  const l = p?.v.clips.filter((c) => glatt(c[0]) === glatt(text));
  const c = l?.find((x) => x[1] === wer) ?? l?.[0];
  return c && p ? new Blob([p.daten.slice(c[2], c[2] + c[3])], { type: 'audio/mpeg' }) : null;
}
export const LANGSAM = 0.72;

/** Spielt die Aufnahme eines Textes. Gibt es keine, spricht das Gerät. Kommt zurück, wenn alles gesagt ist, und meldet, ob etwas zu hören war. */
export async function vorspielen(text: string, o: { lektion?: string; wer?: string; langsam?: boolean } = {}): Promise<boolean> {
  still();
  const ich = lauf;
  const b = o.lektion ? await clip(text, o.lektion, o.wer) : null;
  if (ich !== lauf) return true;
  if (!b) return sagen(text, { langsam: !!o.langsam, weiter: true });
  await abspielen(b, o.langsam ? LANGSAM : 1, ich);
  return true;
}
/** Eigene Aufnahme anhören */
export async function eigenes(ton: Float32Array, rate = 16_000): Promise<void> {
  still();
  const k = tonwerk();
  const p = k.createBuffer(1, ton.length, rate);
  p.copyToChannel(ton as Float32Array<ArrayBuffer>, 0);
  const q = new AudioBufferSourceNode(k, { buffer: p });
  q.connect(k.destination);
  q.start();
  quelle = q;
  await new Promise<void>((ok) => {
    aufhoeren = ok;
    q.onended = () => ok();
  });
}

/* ---------- Das Gerät spricht ---------- */

/** Zeichen, die niemand vorlesen soll */
const sprechbar = (t: string): string => t.replace(/[*_`#]/g, '').replace(/\p{Extended_Pictographic}|\u{fe0f}/gu, '').replace(/\s+/g, ' ').trim();

let stimmen: SpeechSynthesisVoice[] = [];
const synth = speechSynthesisDa();
if (synth) {
  const holen = () => (stimmen = synth.getVoices().filter((v) => /^en[-_]/i.test(v.lang)));
  holen();
  synth.addEventListener?.('voiceschanged', holen);
}
const beste = (): SpeechSynthesisVoice | undefined =>
  [...stimmen].sort((a, b) => punkte(b) - punkte(a))[0];
const punkte = (v: SpeechSynthesisVoice) => (/natural|premium|enhanced|siri/i.test(v.name) ? 4 : 0) + (/google|online/i.test(v.name) ? 2 : 0) + (/en[-_]GB/i.test(v.lang) ? 1 : 0) + (v.default ? 1 : 0);

export async function sagen(text: string, o: { langsam?: boolean; weiter?: boolean; beginnt?: () => void } = {}): Promise<boolean> {
  if (!o.weiter) still();
  const ich = lauf;
  const t = sprechbar(text);
  if (!t) return true;
  if (pc && !o.langsam && (await pc.spracheStand().catch(() => null))?.stimmeDa) {
    if (ich !== lauf) return true;
    return pocket(t, ich, o.beginnt);
  }
  if (ich !== lauf) return true;
  if (ART === 'android') {
    const { TextToSpeech } = await import('@capacitor-community/text-to-speech');
    o.beginnt?.();
    return TextToSpeech.speak({ text: t, lang: 'en-GB', rate: o.langsam ? 0.6 : 0.95 }).then(() => true, () => ich !== lauf);
  }
  if (!synth || (!stimmen.length && !synth.getVoices().some((v) => /^en/i.test(v.lang)))) return false;
  // Chrome bricht lange Texte nach etwa 15 Sekunden ab. Satzweise passiert das nicht.
  for (const satz of t.match(/[^.!?]+[.!?]*\s*/g) ?? [t]) {
    if (ich !== lauf) return true;
    await new Promise<void>((ok) => {
      const u = new SpeechSynthesisUtterance(satz.trim());
      const v = beste();
      if (v) u.voice = v;
      u.lang = v?.lang ?? 'en-GB';
      u.rate = o.langsam ? 0.65 : 0.95;
      u.onstart = () => o.beginnt?.();
      u.onend = u.onerror = () => ok();
      aufhoeren = ok;
      synth.speak(u);
    });
  }
  return true;
}

const POCKET_RATE = 24_000;
let pocketKlang: AudioContext | null = null;
/** Stimme im PC-Programm: Der Anfang ist schon zu hören, während der Rest noch entsteht. */
async function pocket(text: string, ich: number, beginnt?: () => void): Promise<boolean> {
  const stimme = lesen().einst.stimme;
  const k = (pocketKlang ??= new AudioContext({ sampleRate: POCKET_RATE }));
  void k.resume();
  const l: AudioBufferSourceNode[] = [];
  let ende = 0;
  let zu = () => undefined as void;
  const abbruch = new Promise<void>((ok) => (zu = ok));
  aufhoeren = () => {
    for (const q of l) q.stop();
    void pc!.spracheVerwerfen(text, stimme).catch(() => undefined);
    zu();
  };
  try {
    for (let n = 0; ; n++) {
      const ton = await pc!.spracheSprechen(text, n, stimme);
      if (ich !== lauf) return true;
      if (!ton) break;
      if (!ton.length) continue;
      const p = k.createBuffer(1, ton.length, POCKET_RATE);
      p.copyToChannel(ton as Float32Array<ArrayBuffer>, 0);
      const q = new AudioBufferSourceNode(k, { buffer: p });
      q.connect(k.destination);
      // Etwas Vorrat vor dem ersten Stück, damit es auf langsamen Rechnern nicht stockt
      const wann = Math.max(ende, k.currentTime + (l.length ? 0.01 : 0.25));
      q.start(wann);
      ende = wann + p.duration;
      l.push(q);
      if (l.length === 1) beginnt?.();
    }
    const letzte = l.at(-1);
    if (letzte) await Promise.race([new Promise<void>((ok) => (letzte.onended = () => ok())), abbruch]);
    return true;
  } catch {
    return false;
  }
}

/* ---------- Kleine Klänge ---------- */

/** Zwei kurze Töne nach oben für richtig, einer nach unten für falsch, drei für geschafft */
export function klingeln(art: 'gut' | 'falsch' | 'fertig'): void {
  if (!lesen().einst.toene) return;
  const k = tonwerk();
  const l = { gut: [660, 880], falsch: [240], fertig: [523, 659, 784] }[art];
  l.forEach((hz, i) => {
    const [o, g] = [k.createOscillator(), k.createGain()];
    const t = k.currentTime + i * 0.09;
    o.type = 'sine';
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(k.destination);
    o.start(t);
    o.stop(t + 0.24);
  });
}
