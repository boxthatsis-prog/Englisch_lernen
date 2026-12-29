/* Aufnahmen für die Spracherkennung zurechtschneiden */

export const RATE = 16_000;
/** Längere Aufnahmen brauchen zu viel Arbeitsspeicher. */
const LAENGE = 30 * RATE;

/** Teilt lange Aufnahmen an der leisesten Stelle, damit kein Wort zerschnitten wird. */
export function abschnitte(ton: Float32Array): Float32Array[] {
  const l: Float32Array[] = [];
  let rest = ton;
  while (rest.length > LAENGE) {
    let [stelle, leiseste] = [LAENGE, Infinity];
    for (let i = 20 * RATE; i + RATE / 5 <= LAENGE; i += RATE / 20) {
      let s = 0;
      for (let j = i; j < i + RATE / 5; j++) s += rest[j]! ** 2;
      if (s < leiseste) [stelle, leiseste] = [i + RATE / 10, s];
    }
    l.push(rest.subarray(0, stelle));
    rest = rest.subarray(stelle);
  }
  return [...l, rest];
}

/** Liest die Liste der Wortteile, eine Zeile je Teil: „▁Haus 123“ */
export function woerterLesen(liste: string): string[] {
  const l: string[] = [];
  for (const z of liste.split('\n')) {
    const i = z.lastIndexOf(' ');
    if (i > 0) l[Number(z.slice(i + 1))] = z.slice(0, i);
  }
  return l;
}

/** „▁“ steht für den Anfang eines Wortes. */
export const zuText = (teile: string[]): string => teile.join('').replaceAll('▁', ' ').trim();

/** Stelle des größten Werts zwischen `ab` und `bis` */
export function groesster(l: ArrayLike<number>, ab: number, bis: number): number {
  let b = ab;
  for (let i = ab + 1; i < bis; i++) if (l[i]! > l[b]!) b = i;
  return b;
}
