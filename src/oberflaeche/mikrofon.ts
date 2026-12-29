import { dezibel, Horcher } from '../kern/horcher.ts';
import { ART, pc } from './geraet.ts';
import horchwerk from './horchwerk.js?url';
import { still } from './ton.ts';
import { aktiv } from './zustand.ts';

/* Aufnehmen und Aufschreiben. Aufnahmen bleiben im Arbeitsspeicher und werden nirgends abgelegt. */

export const RATE = 16_000;
const MIKROFON: Record<string, string> = {
  NotFoundError: 'Kein Mikrofon gefunden. Schließ eins an oder schalte es ein.',
  NotAllowedError: ART === 'pc' ? 'Das Mikrofon ist gesperrt. Erlaube es in den Einstellungen deines Computers unter „Datenschutz“, „Mikrofon“, auch für Desktop-Apps.' : 'Das Mikrofon ist gesperrt. Erlaube es in den Einstellungen für diese App oder Seite.',
  NotReadableError: 'Das Mikrofon lässt sich nicht öffnen. Vielleicht benutzt es gerade ein anderes Programm.',
};
/** Lautstärke von 0 bis 1 für die Anzeige. Läuft an React vorbei, weil sie sich ständig ändert. */
export const pegel = { wert: 0 };

export interface Aufnahme {
  /** Ton mit 16 000 Werten je Sekunde, oder null, wenn nichts gesprochen oder abgebrochen wurde */
  ende: Promise<Float32Array | null>;
  fertig: () => void;
  abbrechen: () => void;
}
async function aufRate(ton: Float32Array, von: number): Promise<Float32Array> {
  if (von === RATE) return ton;
  const k = new OfflineAudioContext(1, Math.ceil((ton.length * RATE) / von), RATE);
  const p = k.createBuffer(1, ton.length, von);
  p.copyToChannel(ton as Float32Array<ArrayBuffer>, 0);
  const q = new AudioBufferSourceNode(k, { buffer: p });
  q.connect(k.destination);
  q.start();
  return (await k.startRendering()).getChannelData(0);
}

/** @param pause So lange Stille in Millisekunden beendet die Aufnahme von selbst. */
export async function aufnehmen(o: { pause?: number; hoechstens?: number; beiStimme?: () => void } = {}): Promise<Aufnahme> {
  still();
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Dieser Browser gibt das Mikrofon nur auf einer sicheren Seite frei (https).');
  const strom = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).catch((f: DOMException) => {
    throw new Error(MIKROFON[f.name] ?? `Das Mikrofon lässt sich nicht öffnen (${f.name}).`);
  });
  const klang = new AudioContext();
  const zu = () => {
    pegel.wert = 0;
    for (const t of strom.getTracks()) t.stop();
    void klang.close();
  };
  try {
    await klang.audioWorklet.addModule(horchwerk);
    if (klang.state !== 'running') await klang.resume();
  } catch (f) {
    zu();
    throw f;
  }
  const werk = new AudioWorkletNode(klang, 'horchwerk', { channelCount: 1, channelCountMode: 'explicit' });
  const horcher = new Horcher({ pause: o.pause ?? 1300, warten: 8000, hoechstens: o.hoechstens ?? 60_000 });
  const teile: Float32Array[] = [];
  let ok: (t: Float32Array | null) => void;
  const ende = new Promise<Float32Array | null>((x) => (ok = x));
  let vorbei = false;
  const schluss = (behalten: boolean) => {
    if (vorbei) return;
    vorbei = true;
    const rate = klang.sampleRate;
    zu();
    if (!behalten || !teile.length) return ok(null);
    const ton = new Float32Array(teile.reduce((n, t) => n + t.length, 0));
    let n = 0;
    for (const t of teile) {
      ton.set(t, n);
      n += t.length;
    }
    void aufRate(ton, rate).then(ok, () => ok(null));
  };
  let gemeldet = false;
  /** Vor dem ersten Wort bleibt nur eine Sekunde, damit der Anfang nicht fehlt. */
  const vorlauf = Math.ceil(klang.sampleRate / 800);
  werk.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
    if (vorbei) return;
    teile.push(data);
    const db = dezibel(data);
    pegel.wert = Math.max(0, Math.min(1, (db + 60) / 45));
    const r = horcher.messen(db, (data.length / klang.sampleRate) * 1000);
    if (!horcher.stimme) teile.splice(0, Math.max(0, teile.length - vorlauf));
    else {
      aktiv();
      if (!gemeldet) o.beiStimme?.();
      gemeldet = true;
    }
    if (r !== 'weiter') schluss(r === 'fertig');
  };
  // Der Ausgang bleibt still. Ohne Anschluss würde der Browser hier nichts rechnen.
  klang.createMediaStreamSource(strom).connect(werk).connect(klang.destination);
  strom.getAudioTracks()[0]!.addEventListener('ended', () => schluss(horcher.stimme));
  return { ende, fertig: () => schluss(horcher.stimme), abbrechen: () => schluss(false) };
}

/* ---------- Aufschreiben ---------- */

export interface Diktat {
  ende: Promise<string>;
  fertig: () => void;
  abbrechen: () => void;
}
type Erkennung = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
const WebErkennung = (): (new () => Erkennung) | undefined => (window as unknown as Record<string, new () => Erkennung>).SpeechRecognition ?? (window as unknown as Record<string, new () => Erkennung>).webkitSpeechRecognition;

/** Womit schreibt dieses Gerät Gesprochenes auf? `fehlt` heißt am PC: Das Modell ist noch nicht geladen. */
export async function erkennungStand(): Promise<'bereit' | 'fehlt' | 'geht-nicht'> {
  if (pc) {
    const s = await pc.spracheStand();
    return s.da ? 'bereit' : s.reicht ? 'fehlt' : 'geht-nicht';
  }
  if (ART === 'android') {
    const { SpeechRecognition } = await import('@capacitor-community/speech-recognition');
    return (await SpeechRecognition.available().catch(() => ({ available: false }))).available ? 'bereit' : 'geht-nicht';
  }
  return WebErkennung() ? 'bereit' : 'geht-nicht';
}
const WEBFEHLER: Record<string, string> = {
  'not-allowed': MIKROFON.NotAllowedError!, 'service-not-allowed': 'Dieser Browser lässt die Spracherkennung hier nicht zu. Tippe deine Antwort oder nimm das Mikrofon deiner Tastatur.',
  'audio-capture': MIKROFON.NotFoundError!, network: 'Die Spracherkennung dieses Browsers braucht Internet.', 'language-not-supported': 'Dieser Browser erkennt kein Englisch.',
};

/** Hört zu und schreibt Englisch auf. Ein leerer Text heißt: nichts verstanden. */
export async function diktieren(beiZwischen: (t: string) => void): Promise<Diktat> {
  still();
  if (pc) {
    void pc.spracheVorbereiten(false).catch(() => undefined);
    const a = await aufnehmen({ pause: 1800, hoechstens: 120_000, beiStimme: () => beiZwischen('…') });
    return { fertig: a.fertig, abbrechen: a.abbrechen, ende: a.ende.then(async (ton) => (ton ? (await pc!.spracheErkennen(ton)).trim() : '')) };
  }
  if (ART === 'android') return androidDiktat(beiZwischen);
  const Art = WebErkennung();
  if (!Art) throw new Error('Dieser Browser kann Gesprochenes nicht aufschreiben. Tippe deine Antwort oder nimm das Mikrofon deiner Tastatur.');
  const e = new Art();
  e.lang = 'en-US';
  e.interimResults = true;
  e.continuous = false;
  let text = '';
  let fehler = '';
  const ende = new Promise<string>((ok, nein) => {
    e.onresult = (x) => {
      aktiv();
      text = Array.from(x.results, (r) => r[0]!.transcript).join(' ').trim();
      beiZwischen(text);
    };
    e.onerror = (x) => (fehler = x.error);
    e.onend = () => (fehler && fehler !== 'no-speech' && fehler !== 'aborted' ? nein(new Error(WEBFEHLER[fehler] ?? `Die Spracherkennung meldet einen Fehler (${fehler}).`)) : ok(fehler === 'aborted' ? '' : text));
  });
  e.start();
  return { ende, fertig: () => e.stop(), abbrechen: () => e.abort() };
}

async function androidDiktat(beiZwischen: (t: string) => void): Promise<Diktat> {
  const { SpeechRecognition } = await import('@capacitor-community/speech-recognition');
  if ((await SpeechRecognition.requestPermissions()).speechRecognition !== 'granted') throw new Error(MIKROFON.NotAllowedError);
  await SpeechRecognition.removeAllListeners();
  let text = '';
  let verworfen = false;
  let ok: (t: string) => void;
  const ende = new Promise<string>((x) => (ok = x));
  const schluss = () => void SpeechRecognition.removeAllListeners().then(() => ok(verworfen ? '' : text));
  await SpeechRecognition.addListener('partialResults', (d) => {
    aktiv();
    text = d.matches?.[0] ?? text;
    beiZwischen(text);
  });
  // Nach dem Ende trifft das letzte Ergebnis manchmal einen Augenblick später ein.
  await SpeechRecognition.addListener('listeningState', (d) => void (d.status === 'stopped' && setTimeout(schluss, 350)));
  await SpeechRecognition.start({ language: 'en-US', partialResults: true, popup: false });
  return {
    ende, fertig: () => void SpeechRecognition.stop().catch(schluss),
    abbrechen: () => {
      verworfen = true;
      void SpeechRecognition.stop().catch(() => undefined).then(schluss);
    },
  };
}
