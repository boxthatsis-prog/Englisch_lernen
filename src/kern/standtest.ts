import { antworten, beginnen, empfehlung, type Einstufung } from './einstufung.ts';
import { STUFEN, type EinstufungsFrage, type StufeId } from './inhalt.ts';
import type { Standtest } from './stand.ts';
import type { Zufall } from './uebungen.ts';

/*
 * Der Standtest misst vier Bereiche einzeln. Grammatik und Wortschatz beginnen bei A1 und steigen, bis eine Stufe nicht mehr klappt.
 * Hören, Lesen und Schreiben beginnen dort und gehen Stufe für Stufe nach oben oder unten, bis die Grenze gefunden ist.
 */

export const BEREICHE = ['sprache', 'hoeren', 'lesen', 'schreiben'] as const;
export type Bereich = (typeof BEREICHE)[number];
export const BEREICH_NAMEN: Record<Bereich, string> = { sprache: 'Grammatik und Wortschatz', hoeren: 'Hören', lesen: 'Lesen', schreiben: 'Schreiben' };
/** Die höchste geschaffte Stufe. Leer heißt: A1 noch nicht geschafft, „aus“ heißt übersprungen. */
export type Erreicht = StufeId | '' | 'aus';
/** Drei von vier. Wer bei drei Antworten nur rät, schafft das in 9 von 81 Fällen. */
const GENUG = 3;

type Fragen = Record<StufeId, EinstufungsFrage[]>;
export interface Lauf {
  beginn: number;
  fassung: number;
  bereich: Bereich;
  sprache: Einstufung;
  /** Stufe des laufenden Blocks beim Hören, Lesen und Schreiben */
  stufe: StufeId;
  richtung: -1 | 0 | 1;
  gestellt: number;
  geschafft: Partial<Record<Bereich, Erreicht>>;
  schwach: string[];
  fertig: boolean;
}

const darunter = (s: StufeId): Erreicht => STUFEN[STUFEN.indexOf(s) - 1] ?? '';
export const laufBeginnen = (fragen: Fragen, fassung: number, zeit = Date.now(), z: Zufall = Math.random): Lauf => ({ beginn: zeit, fassung, bereich: 'sprache', sprache: beginnen(fragen, z), stufe: 'a1', richtung: 0, gestellt: 0, geschafft: {}, schwach: [], fertig: false });

const merken = (l: Lauf, neu: string[]): string[] => [...new Set([...l.schwach, ...neu])];
function bereichFertig(l: Lauf, erreicht: Erreicht): Lauf {
  const geschafft = { ...l.geschafft, [l.bereich]: erreicht };
  const naechster = BEREICHE[BEREICHE.indexOf(l.bereich) + 1];
  return naechster ? { ...l, geschafft, bereich: naechster, stufe: l.sprache.stufe, richtung: 0 } : { ...l, geschafft, fertig: true };
}

/** Eine Frage aus Grammatik und Wortschatz ist beantwortet. */
export function frageBeantwortet(l: Lauf, war: boolean, fragen: Fragen, z: Zufall = Math.random): Lauf {
  const kann = l.sprache.offen[0]!.kann;
  const sprache = antworten(l.sprache, war, fragen, z);
  const n = { ...l, sprache, gestellt: l.gestellt + 1, schwach: war ? l.schwach : merken(l, [kann]) };
  if (!sprache.fertig) return n;
  // Wer die letzte Stufe schafft, hat dort einen Anteil von mindestens sechs aus acht.
  return bereichFertig(n, (sprache.anteile[sprache.stufe] ?? 0) >= 0.75 ? sprache.stufe : darunter(sprache.stufe));
}

/** Ein Block aus vier Fragen beim Hören, Lesen oder Schreiben ist beantwortet. */
export function blockBeantwortet(l: Lauf, richtig: number, schwach: string[] = []): Lauf {
  const n = { ...l, gestellt: l.gestellt + 4, schwach: merken(l, schwach) };
  const i = STUFEN.indexOf(l.stufe);
  if (richtig >= GENUG) return l.richtung === -1 || i === STUFEN.length - 1 ? bereichFertig(n, l.stufe) : { ...n, stufe: STUFEN[i + 1]!, richtung: 1 };
  return l.richtung === 1 || i === 0 ? bereichFertig(n, darunter(l.stufe)) : { ...n, stufe: STUFEN[i - 1]!, richtung: -1 };
}
export const ueberspringen = (l: Lauf): Lauf => bereichFertig(l, 'aus');

/** Als Gesamtstand zählt, was in allen Bereichen bis auf höchstens einen geschafft ist. */
export function gesamt(g: Lauf['geschafft']): StufeId | '' {
  const l = BEREICHE.map((b) => g[b]).filter((x): x is StufeId | '' => x !== undefined && x !== 'aus').map((x) => (x ? STUFEN.indexOf(x) : -1)).sort((a, b) => a - b);
  return STUFEN[l[1] ?? l[0] ?? -1] ?? '';
}
export function auswerten(l: Lauf, zeit = Date.now()): Standtest {
  const g = gesamt(l.geschafft);
  // Los geht es über dem Gesamtstand, aber nie über der Stufe, an der die Grammatik hängt: Darauf bauen die Lektionen auf.
  const naechste = STUFEN[STUFEN.indexOf(g as StufeId) + 1];
  const einstieg = naechste && STUFEN.indexOf(naechste) < STUFEN.indexOf(l.sprache.stufe) ? `${naechste}-01` : empfehlung(l.sprache);
  const e = (b: Bereich) => l.geschafft[b] ?? 'aus';
  return { zeit, fassung: l.fassung, sprache: e('sprache'), hoeren: e('hoeren'), lesen: e('lesen'), schreiben: e('schreiben'), gesamt: g, einstieg, schwach: l.schwach.slice(-8) };
}
export const testverlauf = (t: Record<string, Standtest>): Standtest[] => Object.values(t).sort((a, b) => b.zeit - a.zeit);

/** Der Satz mit eingesetzter Lösung. Wer alles statt nur der Lücke schreibt, hat trotzdem recht. */
export const eingesetzt = (satz: string, loesung: string): string => satz.replace(loesung.startsWith("'") ? / ?___/ : '___', loesung);
