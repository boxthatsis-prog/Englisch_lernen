import type { BrowserWindow } from 'electron';
import { createReadStream } from 'node:fs';
import { readdir, rm, stat } from 'node:fs/promises';
import { availableParallelism, totalmem } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { SpracheStand, Vorlesestimme } from '../bruecke.ts';
import { Allein, ausDemNetz, geprueftLaden, rechenfenster, type Modell, type Rechenart } from './rechnen.ts';

/*
 * Hören und Sprechen, ganz auf diesem Rechner. Hören: Parakeet TDT 0.6b v3 von NVIDIA (CC-BY-4.0, https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3),
 * umgerechnet von istupakov. Sprechen: Pocket TTS von Kyutai mit zwei Stimmen aus dem VCTK-Datensatz (alles CC-BY-4.0, https://huggingface.co/kyutai/pocket-tts),
 * umgerechnet von KevinAHM, zusammengestellt von OpenVoiceOS.
 * Die Spracherkennung von Chromium scheidet aus, sie schickt Aufnahmen an Google und geht in Electron nicht.
 */

export type Dateien = Record<string, Modell>;
/** Feste Fassung mit festen Prüfsummen: Was dort später ausgetauscht wird, nimmt das Programm nicht an. */
const quelle = (ort: string, fassung: string) => (datei: string, groesse: number, sha256: string): Modell => ({ adresse: `https://huggingface.co/${ort}/resolve/${fassung}/${datei}`, groesse, sha256 });

const p = quelle('istupakov/parakeet-tdt-0.6b-v3-onnx', '14bad591109f9512ad41f964d38c55b3c5d4a67e');
export const PARAKEET: Dateien = {
  klang: p('nemo128.onnx', 138_778, '52a876971ab68a567d3654ae5790234601146ca2808381204e00fdc5b99a3c07'),
  hoeren: p('encoder-model.int8.onnx', 636_386_400, '9aae7296cc0207f48dab8f983a8a359ec21cf7bdc224d0e70af1a817681cc441'),
  schreiben: p('decoder_joint-model.int8.onnx', 23_543_873, '4a4a463225c6fb65618ce2d26b4a38e825a372a170b7dcbc1cd23a3e6d6dc5b0'),
  woerter: p('vocab.txt', 93_939, 'd58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d'),
};

const s = quelle('OpenVoiceOS-Model-Exports/pockettts-en-kyutai-2026_04-unicode', 'c1fe1f93a8c86b761c69e18bfd5348bcb7e6c11c');
export const POCKET: Dateien = {
  lesen: s('text_conditioner_int8.onnx', 16_388_384, '24c0642bff11a4e1435c004d0c2aa6c68e093fadfa35f0f0dba849ac67f25ac3'),
  denken: s('flow_lm_main_int8.onnx', 76_341_079, 'f9bd8106b79a0192c1c43399ab938fb24900a95c1c599870d75a884e99000116'),
  formen: s('flow_lm_flow_int8.onnx', 9_962_530, '3dd781ee5abee9e195320bf0106bebd6372a852b3b36352524ee78b40554635d'),
  ton: s('mimi_decoder_int8.onnx', 22_684_077, '3630450a3297a101792a6ac66619ebc70ab916b265e6220c2afaef8b1673f925'),
  woerter: s('tokenizer.model', 59_339, 'd461765ae179566678c93091c5fa6f2984c31bbe990bf1aa62d92c64d91bc3f6'),
  vera: s('voices/vera.safetensors', 6_735_096, '4bf50ddd957b5d218b264fdcf18efbbc7384d12da3eca98ca19b9e8dd6976acc'),
  charles: s('voices/charles.safetensors', 6_194_424, '299edc20182eeccfbf94e308626f259da4fbf339daa8d5905218f2b1774639b8'),
};

/** Mit weniger als 8 GB (abzüglich dessen, was der Rechner selbst belegt) wird es zu eng. */
const SPEICHER_MIN = 7 * 1024 ** 3;
/** So lange bleibt ein Modell nach dem letzten Satz im Speicher, damit der nächste ohne Ladezeit geht. */
const RUHE = 10 * 60_000;
const ENG = 'Der Arbeitsspeicher hat nicht gereicht. Schließe andere Programme und versuche es noch einmal.';

/** Ein Modell mit seinen Dateien und seinem unsichtbaren Fenster */
class Modellwerk {
  private fenster: Promise<BrowserWindow> | null = null;
  private uhr: ReturnType<typeof setTimeout> | undefined;
  private eingabe: Float32Array | null = null;
  readonly groesse: number;

  constructor(private readonly art: Rechenart, private readonly name: string, private readonly ordner: string, private readonly laufzeit: string, private readonly dateien: Dateien) {
    this.groesse = Object.values(dateien).reduce((summe, d) => summe + d.groesse, 0);
    // Was nicht dazugehört, stammt von einer früheren Fassung und belegt nur Platz.
    void readdir(ordner).then((l) => Promise.all(l.filter((n) => !(n.replace(/\.teil$/, '') in dateien)).map((n) => rm(path.join(ordner, n), { force: true }))), () => undefined);
  }

  private hat(name: string): Promise<boolean> {
    return stat(path.join(this.ordner, name)).then((x) => x.size === this.dateien[name]!.groesse, () => false);
  }

  async da(): Promise<boolean> {
    return (await Promise.all(Object.keys(this.dateien).map((n) => this.hat(n)))).every(Boolean);
  }

  async laden(signal: AbortSignal, geladen: (bytes: number) => void): Promise<void> {
    let fertig = 0;
    for (const [name, m] of Object.entries(this.dateien)) {
      if (!(await this.hat(name))) await geprueftLaden(m, path.join(this.ordner, name), ausDemNetz, signal, (x) => geladen(fertig + x * m.groesse));
      geladen((fertig += m.groesse));
    }
  }

  async loeschen(): Promise<void> {
    this.schliessen();
    await rm(this.ordner, { recursive: true, force: true });
  }

  /** Gibt den Arbeitsspeicher frei. */
  schliessen(): void {
    clearTimeout(this.uhr);
    const f = this.fenster;
    this.fenster = null;
    void f?.then((x) => !x.isDestroyed() && x.destroy(), () => undefined);
  }

  oeffnen(): Promise<BrowserWindow> {
    clearTimeout(this.uhr);
    this.fenster ??= (async () => {
      const f = rechenfenster(this.art, this.laufzeit, (pfad) => {
        const name = pfad.slice(1);
        if (name === 'eingabe') return this.eingabe && { daten: new Uint8Array(this.eingabe.buffer, this.eingabe.byteOffset, this.eingabe.byteLength), typ: 'application/octet-stream' };
        const m = this.dateien[name];
        return m ? { daten: Readable.toWeb(createReadStream(path.join(this.ordner, name))) as ReadableStream, typ: 'application/octet-stream', laenge: m.groesse } : null;
      });
      f.webContents.once('render-process-gone', () => this.schliessen());
      try {
        await f.loadURL(`${this.art}://werk/`);
        // Einen Kern übrig lassen, damit der Rechner bedienbar bleibt.
        await f.webContents.executeJavaScript(`starten(${Math.min(8, Math.max(1, availableParallelism() - 1))})`);
        return f;
      } catch (e) {
        this.fenster = null;
        if (!f.isDestroyed()) f.destroy();
        throw /memory|alloc/i.test(String(e)) ? new Error(ENG) : new Error(`${this.name} startet nicht: ${String((e as Error).message ?? e).slice(0, 200)}`);
      }
    })();
    this.uhr = setTimeout(() => this.schliessen(), RUHE);
    this.uhr.unref();
    return this.fenster;
  }

  /** Ruft eine Funktion aus `arbeit.ts` auf. Die Eingabe bleibt nur so lange im Speicher. */
  async rechnen<T>(aufruf: string, eingabe: Float32Array | null = null): Promise<T> {
    const f = await this.oeffnen();
    let zu = () => undefined as void;
    const weg = new Promise<never>((_ok, nein) => (zu = () => nein(new Error(ENG))));
    f.once('closed', zu);
    this.eingabe = eingabe;
    try {
      return (await Promise.race([f.webContents.executeJavaScript(aufruf), weg])) as T;
    } catch (e) {
      this.schliessen();
      throw /memory|alloc/i.test(String(e)) ? new Error(ENG) : e;
    } finally {
      this.eingabe = null;
      if (!f.isDestroyed()) f.off('closed', zu);
    }
  }
}

export class Sprache {
  private readonly allein = new Allein('Die Modelle werden gerade geladen.');
  private readonly hoeren: Modellwerk;
  private readonly stimme: Modellwerk;
  /** Aufnahmen kommen nacheinander an die Reihe. */
  private reihe: Promise<unknown> = Promise.resolve();

  constructor(modelle: string, laufzeit: string, private readonly fortschritt: (text: string, anteil: number) => void, dateien: { hoeren: Dateien; stimme: Dateien } = { hoeren: PARAKEET, stimme: POCKET }) {
    this.hoeren = new Modellwerk('hoeren', 'Die Spracherkennung', path.join(modelle, 'hoeren'), laufzeit, dateien.hoeren);
    this.stimme = new Modellwerk('stimme', 'Die Stimme', path.join(modelle, 'stimme'), laufzeit, dateien.stimme);
  }

  async stand(): Promise<SpracheStand> {
    return { da: await this.hoeren.da(), groesse: this.hoeren.groesse, stimmeDa: await this.stimme.da(), stimmeGroesse: this.stimme.groesse, reicht: totalmem() >= SPEICHER_MIN };
  }

  laden(was: 'hoeren' | 'stimme'): Promise<void> {
    return this.allein.tun(async (signal) => {
      const l = [was === 'hoeren' ? this.hoeren : this.stimme];
      const offen = (await Promise.all(l.map(async (w) => ((await w.da()) ? [] : [w])))).flat();
      const gesamt = offen.reduce((summe, w) => summe + w.groesse, 0);
      const mb = (n: number) => Math.round(n / 1e6);
      let vorher = 0;
      for (const w of offen) {
        await w.laden(signal, (n) => this.fortschritt(`${mb(vorher + n)} von ${mb(gesamt)} MB geladen`, (vorher + n) / gesamt));
        vorher += w.groesse;
      }
    });
  }

  abbrechen(): void {
    this.allein.abbrechen();
  }

  async loeschen(): Promise<void> {
    this.allein.pruefen();
    await Promise.all([this.hoeren.loeschen(), this.stimme.loeschen()]);
  }

  schliessen(): void {
    this.hoeren.schliessen();
    this.stimme.schliessen();
  }

  /** Lädt die Modelle in den Speicher, bevor der erste Satz fertig ist. */
  async vorbereiten(mitStimme: boolean): Promise<void> {
    const st = await this.stand();
    await Promise.all([st.da && this.hoeren.oeffnen(), mitStimme && st.stimmeDa && this.stimme.oeffnen()]);
  }

  /** Nimmt eine Aufnahme mit 16 000 Werten je Sekunde und liefert den Text. */
  erkennen(ton: Float32Array): Promise<string> {
    const text = this.reihe.then(() => this.hoeren.rechnen<string>('erkennen()', ton));
    this.reihe = text.catch(() => undefined);
    return text;
  }

  /** Liefert das n-te Tonstück eines Satzes, nach dem letzten `null`. So ist der Anfang schon zu hören, während der Rest noch entsteht. */
  async sprechen(text: string, n: number, stimme: Vorlesestimme): Promise<Float32Array | null> {
    return this.stimme.rechnen<Float32Array | null>(`stueck(${JSON.stringify(text)}, ${n}, ${JSON.stringify(stimme)})`);
  }

  /** Der Satz wird nicht mehr gebraucht. */
  async verwerfen(text: string, stimme: Vorlesestimme): Promise<void> {
    await this.stimme.rechnen(`verwerfen(${JSON.stringify(text)}, ${JSON.stringify(stimme)})`);
  }
}
