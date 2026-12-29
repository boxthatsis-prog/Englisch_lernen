import type { EinstufungsFrage, StufeId } from './inhalt.ts';
import { STUFEN } from './inhalt.ts';
import { mischen, type Zufall } from './uebungen.ts';

/*
 * Einstufung in Blöcken: Je Stufe bis zu acht Fragen, angefangen bei A1. Wer eine Stufe sicher kann, geht weiter, sonst ist dort der Start.
 * „Weiß ich nicht“ zählt als falsch, damit Raten nicht nötig ist.
 */

export interface Einstufung {
  stufe: StufeId;
  offen: EinstufungsFrage[];
  richtig: number;
  gestellt: number;
  /** Ergebnisse der Stufen, z. B. { a1: 1, a2: 0.5 } */
  anteile: Partial<Record<StufeId, number>>;
  fertig: boolean;
}
const JE_STUFE = 8;
/** Sicher ab sechs von acht */
const GENUG = 6;

export const beginnen = (fragen: Record<StufeId, EinstufungsFrage[]>, z: Zufall = Math.random): Einstufung => ({ stufe: 'a1', offen: mischen(fragen.a1, z).slice(0, JE_STUFE), richtig: 0, gestellt: 0, anteile: {}, fertig: false });

export function antworten(e: Einstufung, war: boolean, fragen: Record<StufeId, EinstufungsFrage[]>, z: Zufall = Math.random): Einstufung {
  const n = { ...e, offen: e.offen.slice(1), richtig: e.richtig + (war ? 1 : 0), gestellt: e.gestellt + 1 };
  const falsch = n.gestellt - n.richtig;
  // Früh aufhören, sobald das Ergebnis dieser Stufe feststeht
  const geschafft = n.richtig >= GENUG;
  const gescheitert = falsch > JE_STUFE - GENUG;
  if (!geschafft && !gescheitert) return n;
  const anteile = { ...e.anteile, [e.stufe]: n.richtig / (geschafft ? n.gestellt : JE_STUFE) };
  const naechste = STUFEN[STUFEN.indexOf(e.stufe) + 1];
  if (!geschafft || !naechste) return { ...n, anteile, fertig: true };
  return { stufe: naechste, offen: mischen(fragen[naechste], z).slice(0, JE_STUFE), richtig: 0, gestellt: 0, anteile, fertig: false };
}

/**
 * Empfohlene erste Lektion. In der ersten nicht gekonnten Stufe beginnt, wer dort wenig wusste, vorn, sonst in der Mitte.
 * Business setzt B1 voraus und wird deshalb nicht automatisch vorgeschlagen, wenn B2 fehlt.
 */
export function empfehlung(e: Einstufung): string {
  const n = e.anteile[e.stufe] ?? 0;
  if (n >= GENUG / JE_STUFE) return e.stufe === 'bu' ? 'bu-07' : `${e.stufe}-07`;
  return `${e.stufe}-${n >= 0.5 ? '05' : '01'}`;
}
