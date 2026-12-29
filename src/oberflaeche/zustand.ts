import { useSyncExternalStore } from 'react';
import { VORGABEN, type Einstellungen } from '../kern/einstellungen.ts';
import type { Tag } from '../kern/stand.ts';
import { leererStand, standSchema, tagVon, zusammenfuehren, type Stand } from '../kern/stand.ts';
import { verbuchen, versuchVerbuchen, wortMerken, fehlerMerken, type Versuch } from '../kern/lernen.ts';
import type { KiEinstellungen } from '../ki/typen.ts';
import { ablegen, aendern, holen } from './speicher.ts';
import { bei, pc } from './geraet.ts';

/* Der Zustand der App: Lernstand, Einstellungen und kurze Meldungen. Gespeichert wird von selbst. */

export interface Meldung {
  id: number;
  art: 'gut' | 'hinweis' | 'fehler';
  text: string;
}
interface App {
  bereit: boolean;
  stand: Stand;
  einst: Einstellungen;
  meldungen: Meldung[];
}
let app: App = { bereit: false, stand: leererStand(), einst: VORGABEN, meldungen: [] };
const hoerer = new Set<() => void>();
export const lesen = (): App => app;
function setzen(neu: Partial<App>): void {
  app = { ...app, ...neu };
  for (const h of hoerer) h();
}
const abonnieren = (h: () => void) => {
  hoerer.add(h);
  return () => void hoerer.delete(h);
};
/** Teil des Zustands. Die Auswahl muss für denselben Zustand denselben Wert liefern, also nichts neu Gebautes. */
export const useApp = <T>(wahl: (a: App) => T): T => useSyncExternalStore(abonnieren, () => wahl(app));
export const useStand = (): Stand => useApp((a) => a.stand);
export const useEinst = (): Einstellungen => useApp((a) => a.einst);

let zahl = 0;
export function melden(art: Meldung['art'], text: string): void {
  const m = { id: ++zahl, art, text };
  setzen({ meldungen: [...app.meldungen.filter((x) => x.text !== text), m].slice(-3) });
  setTimeout(() => meldungWeg(m.id), art === 'fehler' ? 9000 : 5000);
}
export const meldungWeg = (id: number): void => setzen({ meldungen: app.meldungen.filter((m) => m.id !== id) });
export const fehlerMelden = (f: unknown): void => {
  const t = f instanceof Error ? f.message : String(f);
  if (t !== 'Abgebrochen.') melden('fehler', t);
};
/** Führt etwas aus und zeigt einen Fehler als Meldung. */
export const versuchen = async (was: () => unknown): Promise<void> => {
  try {
    await was();
  } catch (f) {
    fehlerMelden(f);
  }
};

/* ---------- Speichern ---------- */

let uhr: ReturnType<typeof setTimeout> | undefined;
let ersetzen = false;
async function sichern(): Promise<void> {
  clearTimeout(uhr);
  uhr = undefined;
  const { stand } = app;
  const ganz = ersetzen;
  ersetzen = false;
  // Ein zweites offenes Fenster kann inzwischen weitergelernt haben. Beides zählt.
  await aendern<Stand>('stand', (alt) => (alt && !ganz ? zusammenfuehren(alt, stand) : stand));
}
const spaeter = () => (uhr ??= setTimeout(() => void versuchen(sichern), 400));
export function standAendern(wie: (s: Stand) => Stand): void {
  const stand = wie(app.stand);
  if (stand === app.stand) return;
  setzen({ stand });
  spaeter();
}
/** Ersetzt alles, zum Beispiel beim Zurücksetzen oder beim Einspielen einer Sicherung */
export function standErsetzen(stand: Stand): void {
  ersetzen = true;
  setzen({ stand });
  void versuchen(sichern);
}
export function einstellen(neu: Partial<Einstellungen>): void {
  setzen({ einst: { ...app.einst, ...neu } });
  void versuchen(() => ablegen('einst', app.einst));
}
export const kiEinstellen = (neu: Partial<KiEinstellungen>): void => einstellen({ ki: { ...app.einst.ki, ...neu } });

export async function laden(): Promise<void> {
  const [stand, einst] = await Promise.all([holen<unknown>('stand'), holen<Partial<Einstellungen>>('einst')]);
  const s = stand === undefined ? null : standSchema.safeParse(stand);
  // Ein unlesbarer Stand bleibt liegen, damit er sich retten lässt.
  if (s && !s.success) await ablegen(`stand-unlesbar-${tagVon()}`, stand);
  setzen({
    bereit: true,
    stand: s?.success ? (s.data as Stand) : leererStand(),
    einst: { ...VORGABEN, ...einst, ki: { ...VORGABEN.ki, ...einst?.ki }, geraet: einst?.geraet || crypto.randomUUID().slice(0, 8) },
  });
  if (s && !s.success) melden('fehler', 'Dein Lernstand ließ sich nicht lesen. Er ist beiseitegelegt. Spiel in den Einstellungen eine Sicherung ein.');
  if (!einst?.geraet) await ablegen('einst', app.einst);
  // Ohne diese Bitte darf der Browser die Daten bei Platzmangel löschen.
  void navigator.storage?.persist?.();
}

const jetzt = () => {
  if (uhr) void versuchen(sichern);
};
addEventListener('pagehide', jetzt);
document.addEventListener('visibilitychange', () => document.hidden && jetzt());

/* ---------- Lernen ---------- */

export const versuch = (v: Versuch): void => standAendern((s) => versuchVerbuchen(s, app.einst.geraet, v));
export const buchen = (dazu: Partial<Tag>): void => standAendern((s) => verbuchen(s, app.einst.geraet, dazu));

let zuletztAktiv = 0;
for (const e of ['pointerdown', 'keydown', 'scroll'] as const) addEventListener(e, () => (zuletztAktiv = Date.now()), { passive: true, capture: true });
/** Beim Zuhören und Sprechen bewegt niemand die Finger, gelernt wird trotzdem. */
export const aktiv = (): void => void (zuletztAktiv = Date.now());
/** Zählt Lernzeit nur, solange die Seite zu sehen ist und in den letzten 45 Sekunden etwas geschah. */
export function zeitZaehlen(): () => void {
  aktiv();
  const u = setInterval(() => !document.hidden && Date.now() - zuletztAktiv < 45_000 && buchen({ sekunden: 5 }), 5000);
  return () => clearInterval(u);
}

if (pc) {
  // Einmal am Tag und beim Lernen alle zehn Minuten eine Sicherung in „Dokumente“
  setInterval(() => void pc!.sichern(JSON.stringify(app.stand)).catch(() => undefined), 10 * 60_000);
  bei('mitgenommen', (l) => {
    standAendern((s) => l.reduce((x, m) => (m.art === 'wort' ? wortMerken(x, m) : fehlerMerken(x, { art: 'gespraech', frage: m.falsch, antwort: m.falsch, richtig: m.richtig, warum: m.warum, lektion: 'gespraech' })), s));
    const w = l.filter((m) => m.art === 'wort').length;
    melden('gut', `Aus dem Unterricht übernommen: ${w} ${w === 1 ? 'Wort' : 'Wörter'}, ${l.length - w} Fehler.`);
  });
}
