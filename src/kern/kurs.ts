import { STUFEN, type StufeId } from './inhalt.ts';
import { lektionFertig, SCHRITTE, schrittFertig, type Schritt, type Stand } from './stand.ts';

export const LEKTIONEN: string[] = STUFEN.flatMap((s) => Array.from({ length: 12 }, (_, i) => `${s}-${String(i + 1).padStart(2, '0')}`));
export const STUFEN_NAMEN: Record<StufeId, { kurz: string; name: string; kann: string }> = {
  a1: { kurz: 'A1', name: 'Ankommen', kann: 'Einfache Gespräche über dich und deinen Alltag' },
  a2: { kurz: 'A2', name: 'Einleben', kann: 'Reisen, Einkaufen, Erlebtes erzählen' },
  b1: { kurz: 'B1', name: 'Mitreden', kann: 'Meinung sagen, Probleme klären, frei erzählen' },
  b2: { kurz: 'B2', name: 'Überzeugen', kann: 'Diskutieren, Zwischentöne verstehen, genau formulieren' },
  bu: { kurz: 'Business', name: 'Business English', kann: 'E-Mails, Besprechungen, Präsentationen, Verhandlungen' },
};
export const stufeVon = (lektion: string): StufeId => lektion.slice(0, 2) as StufeId;

/** Die Lektion, in der es weitergeht: die erste nicht bestandene ab dem Startpunkt, sonst die erste offene überhaupt */
export function aktuelleLektion(s: Stand): string {
  const ab = Math.max(0, LEKTIONEN.indexOf(s.profil.start));
  // Zuletzt bearbeitete, noch offene Lektion hat Vorrang: Wer springt, will dort weitermachen.
  // Ein danach neu gewählter Einstieg geht aber vor.
  const zuletzt = Object.entries(s.schritte).filter(([, v]) => v.zeit > s.profil.eingestuft).map(([k, v]) => ({ l: k.split('/')[0]!, zeit: v.zeit })).sort((a, b) => b.zeit - a.zeit)[0]?.l;
  if (zuletzt && !lektionFertig(s, zuletzt)) return zuletzt;
  const nach = zuletzt ? LEKTIONEN.indexOf(zuletzt) : ab;
  return LEKTIONEN.slice(Math.max(ab, nach)).find((l) => !lektionFertig(s, l)) ?? LEKTIONEN.slice(ab).find((l) => !lektionFertig(s, l)) ?? LEKTIONEN.find((l) => !lektionFertig(s, l)) ?? LEKTIONEN.at(-1)!;
}
export const naechsterSchritt = (s: Stand, lektion: string): Schritt => SCHRITTE.find((x) => !schrittFertig(s, lektion, x)) ?? 'test';
