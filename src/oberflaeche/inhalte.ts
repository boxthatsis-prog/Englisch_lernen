import plan from 'virtual:kursplan';
import type { Fassung, Lektion, StufeId, EinstufungsFrage, Wort } from '../kern/inhalt.ts';
import { LEKTIONEN } from '../kern/kurs.ts';
import { glatt } from '../kern/antwort.ts';
import { eigeneListe } from '../kern/lernen.ts';
import type { Stand } from '../kern/stand.ts';

/* Lektionen kommen einzeln, sobald sie gebraucht werden. Titel und Ziele aller Lektionen sind von Anfang an da. */

export const PLAN = plan;
const dateien = import.meta.glob<Lektion>('../../inhalte/{a1,a2,b1,b2,bu}/*.json', { import: 'default' });
const einstufung = import.meta.glob<EinstufungsFrage[]>('../../inhalte/einstufung/*.json', { import: 'default' });
const standtest = import.meta.glob<Fassung[]>('../../inhalte/standtest/*.json', { import: 'default' });
const da = new Map<string, Promise<Lektion>>();
export function lektionHolen(id: string): Promise<Lektion> {
  let l = da.get(id);
  if (!l) {
    const d = dateien[`../../inhalte/${id.replace('-', '/')}.json`];
    l = d ? d() : Promise.reject(new Error('Diese Lektion gibt es nicht.'));
    void l.then((x) => merken(x.woerter), () => da.delete(id));
    da.set(id, l);
  }
  return l;
}
export const gibtEs = (id: string): boolean => LEKTIONEN.includes(id);
export async function einstufungHolen(): Promise<Record<StufeId, EinstufungsFrage[]>> {
  return Object.fromEntries(await Promise.all((['a1', 'a2', 'b1', 'b2', 'bu'] as const).map(async (s) => [s, await einstufung[`../../inhalte/einstufung/${s}.json`]!()]))) as Record<StufeId, EinstufungsFrage[]>;
}
export async function standtestHolen(): Promise<{ fragen: Record<StufeId, EinstufungsFrage[]>; texte: Record<StufeId, Fassung[]> }> {
  const texte = Object.fromEntries(await Promise.all((['a1', 'a2', 'b1', 'b2', 'bu'] as const).map(async (s) => [s, await standtest[`../../inhalte/standtest/${s}.json`]!()]))) as Record<StufeId, Fassung[]>;
  return { fragen: await einstufungHolen(), texte };
}

/** Wörter, die es gibt: Wer eins davon statt des richtigen schreibt, hat sich nicht vertippt. */
export const BEKANNT = new Set<string>(plan.woerter);
const merken = (l: Wort[]) => {
  for (const w of l) for (const x of glatt(`${w.en} ${w.satz}`).split(' ')) BEKANNT.add(x);
};

export interface Vokabel {
  id: string;
  lektion: string;
  wort: Wort;
}
/** Wörter zu ihren Karten. Karten, deren Wort es nicht mehr gibt, fallen still weg. */
export async function vokabelnZu(s: Stand, ids: string[]): Promise<Vokabel[]> {
  const eigene = new Map(eigeneListe(s).map((w) => [`eigene/${w.id}`, w]));
  const lektionen = [...new Set(ids.map((i) => i.slice(0, i.indexOf('/'))))].filter(gibtEs);
  const l = new Map(await Promise.all(lektionen.map(async (x) => [x, await lektionHolen(x)] as const)));
  return ids.flatMap((id) => {
    const lektion = id.slice(0, id.indexOf('/'));
    const w = eigene.get(id);
    if (w) return [{ id, lektion, wort: eigenesWort(w) }];
    const wort = l.get(lektion)?.woerter.find((x) => x.en === id.slice(id.indexOf('/') + 1));
    return wort ? [{ id, lektion, wort }] : [];
  });
}
export const eigenesWort = (w: { en: string; de: string; satz: string; satzDe: string }): Wort => ({ en: w.en, de: w.de, art: 'wendung', satz: w.satz || w.en, satzDe: w.satzDe || w.de });
