import { z } from 'zod';
import type { Karte } from './wiederholung.ts';

/*
 * Der Lernstand. Er ist so gebaut, dass sich zwei Geräte ohne Rückfrage zusammenführen lassen: Jede Karte kennt ihre letzte Wiederholung,
 * jeder Tag zählt je Gerät für sich, und Erreichtes geht nie verloren.
 */

export const SCHRITTE = ['woerter', 'dialog', 'grammatik', 'lesen', 'aussprache', 'sprechen', 'schreiben', 'test'] as const;
export type Schritt = (typeof SCHRITTE)[number];

const zahl = z.number().finite();
const karte = z.object({ faellig: zahl, zuletzt: zahl, stabil: zahl, schwer: zahl, abstand: zahl, schritt: zahl, mal: zahl, vergessen: zahl, zustand: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]) });
const tag = z.object({ punkte: zahl, aufgaben: zahl, richtig: zahl, sekunden: zahl, gesprochen: zahl, geschrieben: zahl });
export type Tag = z.infer<typeof tag>;

export const profilSchema = z.object({
  name: z.string().max(40),
  /** Wozu Englisch? Die KI wählt danach ihre Beispiele. */
  ziel: z.string().max(300),
  beruf: z.string().max(120),
  minuten: zahl,
  /** Lektion, ab der es losgeht, und wann sie gewählt wurde */
  start: z.string(),
  eingestuft: zahl,
  geaendert: zahl,
});
export type Profil = z.infer<typeof profilSchema>;

const fehler = z.object({ art: z.string(), frage: z.string(), antwort: z.string(), richtig: z.string(), warum: z.string(), lektion: z.string(), zeit: zahl, erledigt: zahl });
export type Fehler = z.infer<typeof fehler>;
const eigenes = z.object({ en: z.string(), de: z.string(), satz: z.string(), satzDe: z.string(), zeit: zahl, geloescht: zahl });
export type Eigenes = z.infer<typeof eigenes>;
const text = z.object({ lektion: z.string(), auftrag: z.string(), text: z.string(), rueckmeldung: z.string(), zeit: zahl });
export type Schreibtext = z.infer<typeof text>;

const erreicht = z.enum(['', 'aus', 'a1', 'a2', 'b1', 'b2', 'bu']);
const standtest = z.object({ zeit: zahl, fassung: zahl, sprache: erreicht, hoeren: erreicht, lesen: erreicht, schreiben: erreicht, gesamt: z.enum(['', 'a1', 'a2', 'b1', 'b2', 'bu']), einstieg: z.string(), schwach: z.array(z.string()) });
export type Standtest = z.infer<typeof standtest>;

export const standSchema = z.object({
  version: z.literal(1),
  profil: profilSchema,
  /** Schlüssel: Lektion und englisches Wort, z. B. „a1-01/hello“ */
  karten: z.record(z.string(), karte),
  /** Schlüssel: Lektion und Schritt, z. B. „a1-01/dialog“ */
  schritte: z.record(z.string(), z.object({ prozent: zahl, zeit: zahl })),
  /** Schlüssel: Tag, darin je Gerät */
  tage: z.record(z.string(), z.record(z.string(), tag)),
  fehler: z.record(z.string(), fehler),
  eigene: z.record(z.string(), eigenes),
  texte: z.record(z.string(), text),
  /** Schlüssel: Zeitpunkt. Ältere Sicherungen kennen den Standtest noch nicht. */
  standtests: z.record(z.string(), standtest).default({}),
});
export type Stand = z.infer<typeof standSchema>;

export const leererStand = (): Stand => ({ version: 1, profil: { name: '', ziel: '', beruf: '', minuten: 15, start: '', eingestuft: 0, geaendert: 0 }, karten: {}, schritte: {}, tage: {}, fehler: {}, eigene: {}, texte: {}, standtests: {} });

const vereint = <T>(a: Record<string, T>, b: Record<string, T>, beide: (x: T, y: T) => T): Record<string, T> => {
  const r = { ...a };
  for (const [k, y] of Object.entries(b)) r[k] = k in r ? beide(r[k]!, y) : y;
  return r;
};

/** Führt die Stände zweier Geräte zusammen. Die Reihenfolge ist egal, und mehrmals schadet nicht. */
export function zusammenfuehren(a: Stand, b: Stand): Stand {
  return {
    version: 1,
    profil: b.profil.geaendert > a.profil.geaendert ? b.profil : a.profil,
    karten: vereint<Karte>(a.karten, b.karten, (x, y) => (y.zuletzt > x.zuletzt || (y.zuletzt === x.zuletzt && y.mal > x.mal) ? y : x)),
    schritte: vereint(a.schritte, b.schritte, (x, y) => ({ prozent: Math.max(x.prozent, y.prozent), zeit: Math.max(x.zeit, y.zeit) })),
    tage: vereint(a.tage, b.tage, (x, y) =>
      vereint<Tag>(x, y, (p, q) => ({
        punkte: Math.max(p.punkte, q.punkte), aufgaben: Math.max(p.aufgaben, q.aufgaben), richtig: Math.max(p.richtig, q.richtig),
        sekunden: Math.max(p.sekunden, q.sekunden), gesprochen: Math.max(p.gesprochen, q.gesprochen), geschrieben: Math.max(p.geschrieben, q.geschrieben),
      }))),
    fehler: vereint<Fehler>(a.fehler, b.fehler, (x, y) => ({ ...(y.zeit > x.zeit ? y : x), erledigt: Math.max(x.erledigt, y.erledigt) })),
    eigene: vereint<Eigenes>(a.eigene, b.eigene, (x, y) => ({ ...(y.zeit > x.zeit ? y : x), geloescht: Math.max(x.geloescht, y.geloescht) })),
    texte: vereint<Schreibtext>(a.texte, b.texte, (x, y) => (y.zeit > x.zeit ? y : x)),
    standtests: { ...a.standtests, ...b.standtests },
  };
}

/** Kalendertag am Ort des Lernenden */
export const tagVon = (zeit = Date.now()): string => {
  const d = new Date(zeit);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const tagPlus = (t: string, n: number): string => {
  const [j, m, d] = t.split('-').map(Number);
  return tagVon(new Date(j!, m! - 1, d! + n, 12).getTime());
};

const LEER: Tag = { punkte: 0, aufgaben: 0, richtig: 0, sekunden: 0, gesprochen: 0, geschrieben: 0 };
export const tagSumme = (s: Stand, t: string): Tag =>
  Object.values(s.tage[t] ?? {}).reduce((a, b) => ({ punkte: a.punkte + b.punkte, aufgaben: a.aufgaben + b.aufgaben, richtig: a.richtig + b.richtig, sekunden: a.sekunden + b.sekunden, gesprochen: a.gesprochen + b.gesprochen, geschrieben: a.geschrieben + b.geschrieben }), LEER);

/**
 * Tage in Folge. Ein einzelner freier Tag unterbricht die Serie nicht, solange davor mindestens fünf Lerntage lagen:
 * Wer regelmäßig lernt, soll nicht wegen eines Tages bei null anfangen.
 */
export function serie(s: Stand, heute = tagVon()): number {
  const gelernt = (t: string) => tagSumme(s, t).aufgaben > 0;
  let t = gelernt(heute) ? heute : tagPlus(heute, -1);
  let n = 0;
  let seitPause = 99;
  for (;;) {
    if (gelernt(t)) {
      n++;
      seitPause++;
    } else {
      // Die Pause gilt nur, wenn davor wirklich fünf Tage gelernt wurde und die letzte Pause ebenso lange her ist.
      const davor = [1, 2, 3, 4, 5].every((i) => gelernt(tagPlus(t, -i)));
      if (!n || !davor || seitPause < 5) return n;
      seitPause = 0;
    }
    t = tagPlus(t, -1);
  }
}

export const stufenPunkte = (punkte: number): { stufe: number; von: number; bis: number } => {
  let [stufe, von, bis] = [1, 0, 200];
  while (punkte >= bis) [stufe, von, bis] = [stufe + 1, bis, bis + 200 + stufe * 100];
  return { stufe, von, bis };
};
export const punkteGesamt = (s: Stand): number => Object.keys(s.tage).reduce((n, t) => n + tagSumme(s, t).punkte, 0);

export const schrittFertig = (s: Stand, lektion: string, schritt: Schritt): boolean => (s.schritte[`${lektion}/${schritt}`]?.prozent ?? -1) >= (schritt === 'test' ? 70 : 0);
export const lektionAnteil = (s: Stand, lektion: string): number => SCHRITTE.filter((x) => schrittFertig(s, lektion, x)).length / SCHRITTE.length;
/** Bestanden ist eine Lektion mit dem Test, auch ohne die anderen Schritte. */
export const lektionFertig = (s: Stand, lektion: string): boolean => schrittFertig(s, lektion, 'test');
