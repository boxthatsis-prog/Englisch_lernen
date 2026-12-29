import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade } from 'ts-fsrs';

/*
 * Verteiltes Wiederholen nach FSRS (https://github.com/open-spaced-repetition). Jedes Wort kommt kurz bevor es vermutlich vergessen wäre
 * wieder dran. Angestrebt wird, dass 90 von 100 Wörtern beim nächsten Mal sitzen.
 */

const planer = fsrs(generatorParameters({ request_retention: 0.9, maximum_interval: 365, enable_fuzz: true }));

/** Karte in der gespeicherten Form, Zeiten als Millisekunden */
export interface Karte {
  faellig: number;
  zuletzt: number;
  stabil: number;
  schwer: number;
  abstand: number;
  schritt: number;
  mal: number;
  vergessen: number;
  zustand: 0 | 1 | 2 | 3;
}
export type Note = 'nochmal' | 'schwer' | 'gut' | 'leicht';
const NOTEN: Record<Note, Grade> = { nochmal: Rating.Again, schwer: Rating.Hard, gut: Rating.Good, leicht: Rating.Easy };

const zuFsrs = (k: Karte): Card => ({
  due: new Date(k.faellig), stability: k.stabil, difficulty: k.schwer, elapsed_days: 0, scheduled_days: k.abstand, learning_steps: k.schritt,
  reps: k.mal, lapses: k.vergessen, state: k.zustand as State, ...(k.zuletzt ? { last_review: new Date(k.zuletzt) } : {}),
});
const vonFsrs = (c: Card): Karte => ({
  faellig: c.due.getTime(), zuletzt: c.last_review?.getTime() ?? 0, stabil: Math.round(c.stability * 1000) / 1000, schwer: Math.round(c.difficulty * 1000) / 1000,
  abstand: c.scheduled_days, schritt: c.learning_steps, mal: c.reps, vergessen: c.lapses, zustand: c.state as Karte['zustand'],
});

export const neueKarte = (jetzt = Date.now()): Karte => vonFsrs(createEmptyCard(new Date(jetzt)));
export const benoten = (k: Karte, note: Note, jetzt = Date.now()): Karte => vonFsrs(planer.next(zuFsrs(k), new Date(jetzt), NOTEN[note]).card);

/** Sitzt: Das Wort bleibt voraussichtlich mindestens drei Wochen. */
export const sitzt = (k: Karte): boolean => k.zustand === State.Review && k.stabil >= 21;

/**
 * Wie die Karte abgefragt wird. Erst erkennen, dann selbst schreiben, dann nur hören, dann sprechen: Die Hürde wächst mit der Sicherheit.
 */
export type Abfrage = 'erkennen' | 'schreiben' | 'hoeren' | 'sprechen';
export function abfrage(k: Karte, moeglich: { ton: boolean; mikrofon: boolean }): Abfrage {
  if (k.mal < 1 || (k.zustand !== State.Review && k.vergessen > 2)) return 'erkennen';
  if (k.stabil < 4) return 'schreiben';
  const reihe: Abfrage[] = ['schreiben', ...(moeglich.ton ? (['hoeren'] as const) : []), ...(moeglich.mikrofon ? (['sprechen'] as const) : [])];
  return reihe[k.mal % reihe.length]!;
}

/** Fällige Karten, die am stärksten verblassten zuerst */
export function faellige<T extends { karte: Karte }>(alle: T[], jetzt = Date.now()): T[] {
  return alle.filter((x) => x.karte.faellig <= jetzt).sort((a, b) => (a.karte.faellig - jetzt) / Math.max(0.5, a.karte.stabil) - (b.karte.faellig - jetzt) / Math.max(0.5, b.karte.stabil));
}
