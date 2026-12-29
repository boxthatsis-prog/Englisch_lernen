/*
 * Aussprachebewertung: Das Modell hört Laute, nicht Wörter. Für jeden erwarteten Laut wird verglichen, wie gut er zur Aufnahme passt und
 * wie gut der beste andere Laut (oder gar keiner) passt. Verfahren: „Goodness of Pronunciation“ ohne feste Lautgrenzen auf CTC-Ausgaben.
 * Werte sind Logarithmen; je weiter unter null, desto besser passt etwas anderes.
 */

/** Ausgaben des Modells in fester Reihenfolge, ARPABET-Laute von AA bis ZH */
export const VOKABULAR = ['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'B', 'CH', 'D', 'DH', 'EH', 'ER', 'EY', 'F', 'G', 'HH', 'IH', 'IY', 'JH', 'K', 'L', 'M', 'N', 'NG', 'OW', 'OY', 'P', 'R', 'S', 'SH', 'T', 'TH', 'UH', 'UW', 'V', 'W', 'Y', 'Z', 'ZH', '[UNK]', '[PAD]'] as const;
const LEER = VOKABULAR.indexOf('[PAD]');
const LAUTE = VOKABULAR.flatMap((v, i) => (/^[A-Z]+$/.test(v) ? [i] : []));

/** Laute, die je nach Akzent und Tempo wechseln dürfen. Britisch und Amerikanisch gelten beide. */
const FREI: Record<string, string> = {
  AH: 'AH IH EH UH ER AA', ER: 'ER AH R', AA: 'AA AO AH AE', AO: 'AO AA OW', AE: 'AE AA', OW: 'OW AO', UW: 'UW UH', UH: 'UH UW AH', IH: 'IH AH IY', IY: 'IY IH',
};
const nummer = (l: string): number => VOKABULAR.indexOf(l as never);
const NIE = -1e30;
const plus = (a: number, b: number): number => (a > b ? a + Math.log1p(Math.exp(b - a)) : b === -Infinity || b <= NIE ? a : b + Math.log1p(Math.exp(a - b)));

export interface Lautwert {
  soll: string;
  /** Der Laut, der am besten passt, wenn es nicht der erwartete ist. Leer heißt: ausgelassen. */
  gehoert: string;
  /** Abstand zum besten Gegenspieler, über null ist gut */
  wert: number;
}

/** @param lp Log-Wahrscheinlichkeiten, `zeiten` Zeilen mit je `V` Werten. Das Modell liefert mehr Spalten, als das Vokabular Einträge hat. */
export function bewerten(lp: Float32Array, zeiten: number, V: number, laute: string[]): Lautwert[] {
  const T = zeiten;
  const n = laute.length;
  if (!n || T < n) return laute.map((soll) => ({ soll, gehoert: '', wert: NIE }));
  const seq = laute.map((l) => (FREI[l] ?? l).split(' ').map(nummer));
  const S = 2 * n + 1;
  const em = new Float64Array(T * S);
  for (let t = 0; t < T; t++)
    for (let s = 0; s < S; s++) {
      if (s % 2 === 0) em[t * S + s] = lp[t * V + LEER]!;
      else {
        let x = NIE;
        for (const q of seq[(s - 1) / 2]!) x = plus(x, lp[t * V + q]!);
        em[t * S + s] = x;
      }
    }
  /** Darf die Leerstelle vor Zustand s übersprungen werden? Nicht zwischen gleichen Lauten. */
  const sprung = new Uint8Array(S);
  for (let i = 1; i < n; i++) sprung[2 * i + 1] = seq[i - 1]!.some((q) => seq[i]!.includes(q)) ? 0 : 1;
  const f = new Float64Array(T * S).fill(NIE);
  f[0] = em[0]!;
  f[1] = em[1]!;
  for (let t = 1; t < T; t++)
    for (let s = 0; s < S; s++) {
      let x = f[(t - 1) * S + s]!;
      if (s > 0) x = plus(x, f[(t - 1) * S + s - 1]!);
      if (sprung[s]) x = plus(x, f[(t - 1) * S + s - 2]!);
      f[t * S + s] = x + em[t * S + s]!;
    }
  const b = new Float64Array(T * S).fill(NIE);
  b[(T - 1) * S + S - 1] = 0;
  b[(T - 1) * S + S - 2] = 0;
  for (let t = T - 2; t >= 0; t--)
    for (let s = 0; s < S; s++) {
      const x = (k: number) => b[(t + 1) * S + k]! + em[(t + 1) * S + k]!;
      let y = x(s);
      if (s + 1 < S) y = plus(y, x(s + 1));
      if (s + 2 < S && sprung[s + 2]) y = plus(y, x(s + 2));
      b[t * S + s] = y;
    }
  const F = (t: number, s: number) => f[t * S + s]!;
  /** Von Zustand s ab Zeit t bis zum Ende */
  const R = (t: number, s: number) => em[t * S + s]! + b[t * S + s]!;

  return laute.map((soll, i) => {
    const s = 2 * i + 1;
    const vor = i ? seq[i - 1]! : [];
    const nach = i < n - 1 ? seq[i + 1]! : [];
    const summe = (q: number): number => {
      let innen = NIE;
      let aus = NIE;
      for (let t = 0; t < T; t++) {
        let ein = t === 0 ? (s === 1 ? 0 : NIE) : F(t - 1, s - 1);
        if (t && i && !vor.includes(q)) ein = plus(ein, F(t - 1, s - 2));
        innen = plus(innen, ein) + lp[t * V + q]!;
        let z = t === T - 1 ? (i === n - 1 ? 0 : NIE) : R(t + 1, s + 1);
        if (t < T - 1 && i < n - 1 && !nach.includes(q)) z = plus(z, R(t + 1, s + 2));
        aus = plus(aus, innen + z);
      }
      return aus;
    };
    const meine = new Set(seq[i]);
    let richtig = NIE;
    let gegner = NIE;
    let welcher = '';
    for (const q of LAUTE) {
      const x = summe(q);
      if (meine.has(q)) richtig = plus(richtig, x);
      else if (x > gegner) [gegner, welcher] = [x, VOKABULAR[q]!];
    }
    // Ausgelassen: der Weg am Laut vorbei
    let weg = NIE;
    for (let t = 0; t < T - 1 && n > 1; t++) {
      weg = plus(weg, F(t, s - 1) + R(t + 1, s + 1));
      if (i < n - 1) weg = plus(weg, F(t, s - 1) + R(t + 1, s + 2));
      if (i) weg = plus(weg, F(t, s - 2) + R(t + 1, s + 1));
      if (i && i < n - 1 && !vor.some((q) => nach.includes(q))) weg = plus(weg, F(t, s - 2) + R(t + 1, s + 2));
    }
    if (weg > gegner) [gegner, welcher] = [weg, ''];
    return { soll, gehoert: richtig >= gegner ? soll : welcher, wert: Math.max(-99, Math.min(99, richtig - gegner)) };
  });
}
