import { z } from 'zod';

/** Aufbau einer Lektion. Dieselbe Beschreibung prüft die Dateien in `inhalte/` und liefert der App die Typen. */

export const STUFEN = ['a1', 'a2', 'b1', 'b2', 'bu'] as const;
export type StufeId = (typeof STUFEN)[number];

const text = z.string().trim().min(1);
const paar = z.strictObject({ en: text, de: text });
export type Paar = z.infer<typeof paar>;

export const wortSchema = z.strictObject({
  en: text,
  de: text,
  /** Weitere deutsche Bedeutungen oder erlaubte Antworten */
  auchDe: z.array(text).optional(),
  /** Weitere richtige englische Antworten auf die deutsche Seite */
  auchEn: z.array(text).optional(),
  art: z.enum(['n', 'v', 'adj', 'adv', 'präp', 'pron', 'konj', 'zahl', 'wendung']),
  satz: text,
  satzDe: text,
  tipp: text.optional(),
  bild: text.optional(),
});
export type Wort = z.infer<typeof wortSchema>;

const warum = text.optional();
export const uebungSchema = z.discriminatedUnion('t', [
  z.strictObject({ t: z.literal('wahl'), frage: text, optionen: z.array(text).min(3).max(4), richtig: z.number().int().min(0).max(3), warum }),
  z.strictObject({ t: z.literal('luecke'), satz: text, loesung: z.array(text).min(1), hilfe: text.optional(), de: text.optional(), warum }),
  z.strictObject({ t: z.literal('ordnen'), de: text, satz: text, auch: z.array(text).optional(), stoerer: z.array(text).max(3).optional(), warum }),
  z.strictObject({ t: z.literal('uebersetzen'), de: text, en: z.array(text).min(1), warum }),
  z.strictObject({ t: z.literal('fehler'), satz: text, richtig: z.array(text).min(1), warum: text }),
  z.strictObject({ t: z.literal('umformen'), aufgabe: text, satz: text, loesung: z.array(text).min(1), warum }),
]);
export type Uebung = z.infer<typeof uebungSchema>;

export const frageSchema = z.strictObject({ frage: text, optionen: z.array(text).length(3), richtig: z.number().int().min(0).max(2), warum });
export type Frage = z.infer<typeof frageSchema>;

/** Feste Besetzung der Geschichte. Der Schlüssel bestimmt die Stimme der Tonaufnahme. */
export const FIGUREN = {
  mia: 'Mia Brandt', tom: 'Tom Ellis', priya: 'Priya Shah', jack: 'Jack Miller', grace: 'Grace Okafor',
  frau: 'Frau', mann: 'Mann',
} as const;
export type Figur = keyof typeof FIGUREN;
const figur = z.enum(Object.keys(FIGUREN) as [Figur, ...Figur[]]);

export const lektionSchema = z.strictObject({
  stufe: z.enum(STUFEN),
  nr: z.number().int().min(1).max(12),
  titel: text,
  thema: text,
  ziele: z.array(text).length(3),
  woerter: z.array(wortSchema).min(24).max(28),
  grammatik: z.strictObject({
    titel: text,
    /** Absätze. **fett** hebt hervor, *kursiv* steht für englische Beispiele im Satz. */
    erklaerung: z.array(text).min(2).max(6),
    tabelle: z.strictObject({ kopf: z.array(text).min(2).max(4), zeilen: z.array(z.array(text)).min(2).max(10) }).optional(),
    beispiele: z.array(paar).min(4).max(8),
    fallen: z.array(z.strictObject({ falsch: text, richtig: text, warum: text })).min(2).max(4),
  }),
  uebungen: z.array(uebungSchema).min(16).max(20),
  dialog: z.strictObject({
    titel: text,
    ort: text,
    /** Name einer Nebenfigur, wenn „frau“ oder „mann“ spricht */
    namen: z.partialRecord(figur, text).optional(),
    zeilen: z.array(z.strictObject({ wer: figur, en: text, de: text })).min(10).max(16),
    fragen: z.array(frageSchema).length(4),
  }),
  lesen: z.strictObject({
    titel: text,
    art: text,
    absaetze: z.array(text).min(2).max(6),
    /** Übersetzung je Absatz. Pflicht bis B1, danach reichen die Worthilfen. */
    deutsch: z.array(text).optional(),
    hilfe: z.array(paar).min(3).max(10),
    fragen: z.array(frageSchema).length(4),
  }),
  aussprache: z.strictObject({
    titel: text,
    erklaerung: text,
    paare: z.array(z.tuple([text, text])).max(6).optional(),
    saetze: z.array(text).min(3).max(5),
  }),
  sprechen: z.strictObject({
    situation: text,
    deineRolle: text,
    /** Anweisung an die KI, auf Englisch */
    rolleKi: text,
    /** Erster Satz der KI */
    start: text,
    aufgaben: z.array(text).length(3),
    redemittel: z.array(paar).min(5).max(8),
  }),
  schreiben: z.strictObject({
    auftrag: text,
    punkte: z.array(text).min(3).max(4),
    woerter: z.number().int().min(20).max(250),
    muster: text,
  }),
});
export type Lektion = z.infer<typeof lektionSchema>;

export const einstufungSchema = z.array(z.strictObject({ frage: text, optionen: z.array(text).length(4), richtig: z.number().int().min(0).max(3), kann: text })).length(10);
export type EinstufungsFrage = z.infer<typeof einstufungSchema>[number];

export const lektionId = (l: { stufe: StufeId; nr: number }): string => `${l.stufe}-${String(l.nr).padStart(2, '0')}`;

/** Standtest: je Stufe zwei Fassungen, jede mit einem Hörtext, einem Lesetext und vier Sätzen zum Ergänzen */
export const standtestSchema = z
  .array(
    z.strictObject({
      hoeren: z.strictObject({ titel: text, zeilen: z.array(z.strictObject({ wer: figur, en: text })).min(1).max(10), fragen: z.array(frageSchema).length(4) }),
      lesen: z.strictObject({ titel: text, art: text, absaetze: z.array(text).min(2).max(5), fragen: z.array(frageSchema).length(4) }),
      schreiben: z.array(z.strictObject({ de: text, satz: text, loesungen: z.array(text).min(1), kann: text })).length(4),
    }),
  )
  .length(2);
export type Fassung = z.infer<typeof standtestSchema>[number];
