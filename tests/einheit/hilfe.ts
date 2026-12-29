import { readFileSync } from 'node:fs';
import { einstufungSchema, lektionSchema, STUFEN, type EinstufungsFrage, type Lektion, type StufeId } from '../../src/kern/inhalt.ts';
import { LEKTIONEN } from '../../src/kern/kurs.ts';

const lesen = (pfad: string): unknown => JSON.parse(readFileSync(new URL(`../../inhalte/${pfad}.json`, import.meta.url), 'utf8'));
export const lektion = (id: string): Lektion => lektionSchema.parse(lesen(id.replace('-', '/')));
export const alleLektionen = (): Lektion[] => LEKTIONEN.map(lektion);
export const einstufungsFragen = (): Record<StufeId, EinstufungsFrage[]> => Object.fromEntries(STUFEN.map((s) => [s, einstufungSchema.parse(lesen(`einstufung/${s}`))])) as Record<StufeId, EinstufungsFrage[]>;

/** Fester Zufall, damit ein Fehlschlag sich wiederholen lässt */
export const wuerfel = (saat = 1) => (): number => {
  saat = (saat * 1_103_515_245 + 12_345) % 2_147_483_648;
  return saat / 2_147_483_648;
};
