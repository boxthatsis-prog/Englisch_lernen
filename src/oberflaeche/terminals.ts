import { useSyncExternalStore } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import type { Programm } from '../bruecke.ts';
import { ANRUF, anrufLesen, schirmKern, type AnrufStand } from '../kern/anruf.ts';
import { aktuelleLektion } from '../kern/kurs.ts';
import { lektionDatei, lernstandDatei } from '../kern/lehrer.ts';
import { modellBei } from '../ki/anbieter.ts';
import { stufenVon, wirksam } from '../ki/aufwand.ts';
import type { Aufwand } from '../ki/typen.ts';
import { bei, oeffnen, pc } from './geraet.ts';
import { lektionHolen } from './inhalte.ts';
import { modellListe } from './ki.ts';
import { still } from './ton.ts';
import { aktiv, fehlerMelden, lesen, melden, versuchen } from './zustand.ts';

/*
 * Claude Code und Codex im Fenster „Lehrer“. Die Terminals leben außerhalb von React: Beim Wechsel der Seite läuft der Unterricht weiter.
 * Aufbau wie in WebSchmiede. Das Programm selbst bleibt unverändert, hier kommt nur seine Bildschirmausgabe an.
 */
interface Eintrag {
  sitzung: string;
  term: Terminal;
  fit: FitAddon;
  el: HTMLDivElement;
  gestartet: boolean;
  /** Text, den die App in die Eingabezeile gesetzt hat und der noch nicht abgeschickt ist */
  wartet?: string | undefined;
  modell: string;
  aufwand: Aufwand | undefined;
}
type Lauf = 'aus' | 'laeuft' | 'beendet';
interface Lage {
  claude: Lauf;
  codex: Lauf;
  gestartetMit: Partial<Record<Programm, string>>;
  anruf: { id: Programm; phase: 'startet' | 'an' } | null;
}
let lage: Lage = { claude: 'aus', codex: 'aus', gestartetMit: {}, anruf: null };
const hoerer = new Set<() => void>();
const setzen = (neu: Partial<Lage>) => {
  lage = { ...lage, ...neu };
  hoerer.forEach((h) => h());
};
export const useTerminals = (): Lage => useSyncExternalStore((h) => (hoerer.add(h), () => void hoerer.delete(h)), () => lage);
export const PROGRAMME: Record<Programm, { name: string; ki: string; seite: string; abo: string }> = {
  claude: { name: 'Claude Code', ki: 'Claude', seite: 'https://code.claude.com/docs/en/setup', abo: 'Claude-Abo (Pro, Max, Ultra oder Team)' },
  codex: { name: 'Codex', ki: 'ChatGPT', seite: 'https://developers.openai.com/codex/cli', abo: 'ChatGPT-Abo' },
};

const l = new Map<Programm, Eintrag>();
const zu = (sitzung: string) => [...l].find(([, e]) => e.sitzung === sitzung);
/** Diese Programme starten nach dem Ende gleich wieder. */
const neustart = new Set<Programm>();
const link = (adresse: string) => oeffnen(adresse);

bei('terminalDaten', (d) => zu(d.sitzung)?.[1].term.write(d.daten));
bei('terminalEnde', (d) => {
  const e = zu(d.sitzung);
  if (!e) return;
  setzen({ [e[0]]: 'beendet' });
  if (neustart.delete(e[0])) void versuchen(() => terminalStarten(e[0]));
});

const FARBEN = {
  background: '#101a21', foreground: '#e9eff3', cursor: '#ffd23f', cursorAccent: '#101a21', selectionBackground: '#36505f',
  black: '#1f2b35', red: '#ff7b72', green: '#7ee787', yellow: '#e3b341', blue: '#79c0ff', magenta: '#d2a8ff', cyan: '#76e3ea', white: '#e9eff3',
  brightBlack: '#8b9aa5', brightRed: '#ffa198', brightGreen: '#a5f3b0', brightYellow: '#f2cc60', brightBlue: '#a5d6ff', brightMagenta: '#e2c5ff', brightCyan: '#a5f0f5', brightWhite: '#ffffff',
};

/** Modell und Denkaufwand, wie sie für dieses Programm gewählt sind */
export async function wahlFuer(id: Programm): Promise<{ modell: string; aufwand: Aufwand | undefined }> {
  const e = lesen().einst.ki;
  const modell = modellBei(e, id);
  return { modell, aufwand: wirksam(e.aufwand[id], stufenVon(id, modell, await modellListe(id).catch(() => [])).stufen) };
}
export const wahlText = (w: { modell: string; aufwand: Aufwand | undefined }): string => `${w.modell} ${w.aufwand ?? ''}`;

/** Legt das Terminal an. Das Programm startet, sobald die Fläche sichtbar ist und ihre Größe feststeht. */
export async function terminalStarten(id: Programm): Promise<void> {
  if (lage[id] === 'laeuft') return;
  await document.fonts.load('14px "JetBrains Mono Variable"').catch(() => []);
  const { modell, aufwand } = await wahlFuer(id);
  const { plattform } = await pc!.info();
  terminalLeeren(id);
  const mac = plattform === 'darwin';
  const term = new Terminal({
    fontFamily: '"JetBrains Mono Variable", ui-monospace, monospace', fontSize: 14, lineHeight: 1.2, scrollback: 5000, minimumContrastRatio: 4.5, allowProposedApi: true,
    cursorBlink: !matchMedia('(prefers-reduced-motion: reduce)').matches, theme: FARBEN, linkHandler: { activate: (_e, adresse) => link(adresse) },
  });
  const e: Eintrag = { modell, aufwand, sitzung: crypto.randomUUID(), term, fit: new FitAddon(), el: Object.assign(document.createElement('div'), { className: 'terminal-flaeche' }), gestartet: false };
  term.loadAddon(e.fit);
  term.loadAddon(new Unicode11Addon());
  term.unicode.activeVersion = '11';
  term.loadAddon(new WebLinksAddon((_e, adresse) => link(adresse)));
  term.attachCustomKeyEventHandler((t) => {
    if (t.type !== 'keydown' || t.altKey) return true;
    // Neue Zeile statt Absenden. Strg + J versteht Claude Code in jedem Terminal: https://code.claude.com/docs/en/interactive-mode
    if (t.key === 'Enter' && t.shiftKey) {
      t.preventDefault();
      term.input('\n');
      return false;
    }
    if (mac || !t.ctrlKey) return true;
    if (t.key.toLowerCase() === 'c' && term.hasSelection()) {
      t.preventDefault();
      void versuchen(() => navigator.clipboard.writeText(term.getSelection()));
      term.clearSelection();
      return false;
    }
    // Einfügen übernimmt der Browser
    return t.key.toLowerCase() !== 'v';
  });
  term.onData((t) => {
    aktiv();
    if (t === '\x1b' || t === '\x03' || t.endsWith('\r')) e.wartet = undefined;
    void pc!.terminalEingabe(e.sitzung, t).catch(fehlerMelden);
  });
  term.onResize(({ cols, rows }) => e.gestartet && void pc!.terminalGroesse(e.sitzung, cols, rows).catch(fehlerMelden));
  l.set(id, e);
  setzen({ [id]: 'laeuft', gestartetMit: { ...lage.gestartetMit, [id]: wahlText(e) } });
}

/** Hängt das Terminal in die Oberfläche und passt es laufend an deren Größe an. */
export function terminalEinhaengen(id: Programm, ziel: HTMLElement): () => void {
  const e = l.get(id);
  if (!e) return () => undefined;
  ziel.append(e.el);
  if (!e.term.element) e.term.open(e.el);
  const anpassen = () => {
    if (e.el.clientWidth < 40 || e.el.clientHeight < 40) return;
    e.fit.fit();
    if (e.gestartet) return;
    e.gestartet = true;
    const { stand } = lesen();
    void lektionHolen(aktuelleLektion(stand))
      .then((x) => pc!.terminalStarten(e.sitzung, id, e.term.cols, e.term.rows, e.modell, e.aufwand, { lernstand: lernstandDatei(stand), lektion: lektionDatei(x) }))
      .catch((f: unknown) => {
        fehlerMelden(f);
        terminalLeeren(id);
      });
  };
  const w = new ResizeObserver(anpassen);
  w.observe(e.el);
  anpassen();
  e.term.focus();
  return () => {
    w.disconnect();
    e.el.remove();
  };
}

export const terminalBeenden = (id: Programm): void => {
  const e = l.get(id);
  if (e) void versuchen(() => pc!.terminalBeenden(e.sitzung));
};
/** Beendet das laufende Programm und startet es mit der neuen Auswahl. */
export function terminalNeuStarten(id: Programm): void {
  neustart.add(id);
  terminalBeenden(id);
}
function terminalLeeren(id: Programm): void {
  const e = l.get(id);
  if (!e) return;
  l.delete(id);
  e.term.dispose();
  e.el.remove();
  setzen({ [id]: 'aus' });
}

/**
 * Setzt Text in die Eingabezeile des Programms, ohne Zeilenumbrüche und Steuerzeichen. Geht nur, solange das Programm Eingefügtes
 * von Tastendrücken unterscheidet, sonst könnte ein Buchstabe eine Rückfrage beantworten.
 */
function einsetzen(e: Eintrag, text: string): void {
  e.wartet = text.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]+/g, ' ');
  e.term.paste(e.wartet);
  e.term.focus();
}
/** Die letzten Zeilen des Terminals als Text */
function zeilen(e: Eintrag, mehr = 0): string {
  const b = e.term.buffer.active;
  const ab = Math.max(0, b.baseY - mehr);
  return Array.from({ length: b.baseY + e.term.rows - ab }, (_, i) => b.getLine(ab + i)?.translateToString(true) ?? '').join('\n');
}
/** Wie oft steht der Anfang dieses Textes auf dem Schirm? Rahmen und Umbrüche zählen nicht. */
function aufDemSchirm(e: Eintrag, text: string, allein: boolean): number {
  const [schirm, kern] = [schirmKern(zeilen(e)), schirmKern(text).slice(0, 24)];
  // Ein Befehl gilt nur, wenn er ganz vorn in der Eingabezeile steht.
  return allein ? ['❯', '›', '>'].reduce((n, z) => n + schirm.split(z + kern).length - 1, 0) : schirm.split(kern).length - 1;
}
/**
 * Setzt einen Auftrag in die Eingabezeile und schickt ihn ab. Enter folgt erst, wenn der Text dort wirklich erscheint: Fragt das Programm
 * gerade etwas, nimmt es ihn nicht an, und Enter würde die Frage bestätigen.
 */
export async function terminalSagen(id: Programm, text: string, allein = false): Promise<boolean> {
  const e = l.get(id);
  // Gleich nach dem Start braucht das Programm einen Augenblick, bis seine Eingabezeile da ist.
  for (let i = 0; i < 150 && e && l.get(id) === e && !e.term.modes.bracketedPasteMode; i++) await new Promise((ok) => setTimeout(ok, 100));
  if (!e || l.get(id) !== e || !e.term.modes.bracketedPasteMode) return false;
  const vorher = aufDemSchirm(e, text, allein);
  einsetzen(e, text);
  for (let i = 0; i < (allein ? 60 : 30); i++) {
    await new Promise((ok) => setTimeout(ok, 100));
    if (e.wartet !== text || l.get(id) !== e) return false;
    if (aufDemSchirm(e, text, allein) > vorher) {
      e.term.input('\r');
      return true;
    }
  }
  return false;
}

/* ---------- Live-Anruf: Mikrofon, Stimme und Verbindung gehören dem Programm des Anbieters ---------- */

const phase = () => lage.anruf?.phase;
const warte = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const schirm = (id: Programm): string => {
  const e = l.get(id);
  return e ? zeilen(e, 300) : '';
};
/** Liest den Bildschirm, bis er zweimal dasselbe sagt: Beim Neuzeichnen fehlt für einen Augenblick die Hälfte. */
async function ablesen(id: Programm): Promise<AnrufStand> {
  let vorher = anrufLesen(id, schirm(id));
  for (;;) {
    await warte(200);
    const jetzt = anrufLesen(id, schirm(id));
    if (jetzt.zahl === vorher.zahl && jetzt.lage === vorher.lage) return jetzt;
    vorher = jetzt;
  }
}
/** Ruft Claude oder ChatGPT an und bleibt dabei, bis das Gespräch zu Ende ist. */
export async function anrufen(id: Programm): Promise<void> {
  if (lage.anruf) return;
  still();
  const { ki, name } = PROGRAMME[id];
  const da = () => lage.anruf?.id === id && lage[id] === 'laeuft';
  setzen({ anruf: { id, phase: 'startet' } });
  try {
    if (lage[id] !== 'laeuft') await terminalStarten(id);
    let { zahl } = await ablesen(id);
    if (!(await terminalSagen(id, ANRUF[id].an, true))) {
      if (da()) melden('hinweis', `${name} nimmt den Anruf noch nicht an. Vielleicht wartet dort eine Frage, die Anmeldung, oder in der Eingabezeile steht noch Text. Ruf danach noch einmal an.`);
      return;
    }
    const seit = Date.now();
    let erinnert = false;
    while (da()) {
      const s = await ablesen(id);
      if (phase() === 'an') aktiv();
      if (s.zahl > zahl && s.lage === 'an') setzen({ anruf: { id, phase: 'an' } });
      else if (s.zahl > zahl && s.lage) {
        if (s.lage === 'fehler') melden('fehler', s.text);
        else melden('hinweis', `Das Gespräch mit ${ki} ist beendet.`);
        return;
      } else if (!erinnert && phase() === 'startet' && Date.now() - seit > 20_000) {
        erinnert = true;
        melden('hinweis', `${name} hat sich zu dem Anruf noch nicht gemeldet. Schau bitte in das Fenster, vielleicht wartet dort eine Frage.`);
      }
      zahl = s.zahl;
    }
  } finally {
    setzen({ anruf: null });
  }
}
/** Legt auf. Bestätigt das Programm es nicht, sagt die App das, statt Ruhe vorzutäuschen: Das Mikrofon könnte noch an sein. */
export async function auflegen(): Promise<void> {
  const a = lage.anruf;
  if (!a) return;
  if (await terminalSagen(a.id, ANRUF[a.id].aus, true)) await warte(6000);
  if (!lage.anruf) return;
  const { name } = PROGRAMME[a.id];
  melden('hinweis', `${name} hat das Auflegen nicht bestätigt. Tippe im Fenster ${ANRUF[a.id].aus} oder beende ${name}.`);
}
