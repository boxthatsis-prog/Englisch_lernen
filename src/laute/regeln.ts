import type { Lautwert } from './gop.ts';

/*
 * Aus Lautwerten werden Hinweise für Deutschsprachige. Gemeldet wird nur, was sich beim Prüfen des Modells als verlässlich erwiesen hat.
 * Schwelle und Auswahl stammen aus Messungen, siehe docs/messungen.md. Das fehlende R am Silbenende gilt nie als Fehler, es ist britisch.
 */

const SCHWELLE = -5;
interface Regel {
  /** Laute, die Deutschsprachige hier oft sprechen. Leer heißt: verschluckt. */
  statt: string[];
  name: string;
  tipp: string;
}
const REGELN: Record<string, Regel> = {
  DH: { statt: ['Z', 'D', 'S', 'T', 'V'], name: 'das weiche „th“', tipp: 'Zungenspitze leicht zwischen die Zähne, Stimme an. Kein s und kein d.' },
  TH: { statt: ['S', 'T', 'F', 'D', 'Z', ''], name: 'das harte „th“', tipp: 'Zungenspitze leicht zwischen die Zähne und nur Luft blasen, ohne Stimme.' },
  W: { statt: ['V', 'F'], name: 'das „w“', tipp: 'Lippen rund wie bei „u“, dann öffnen. Die Zähne berühren die Lippe nicht.' },
  V: { statt: ['W', 'F', 'B'], name: 'das „v“', tipp: 'Obere Zähne auf die Unterlippe und Stimme an, wie im deutschen „Wasser“.' },
  JH: { statt: ['CH', 'SH'], name: 'das weiche „j“', tipp: 'Wie „dsch“ in „Dschungel“, mit Stimme. Nicht „tsch“.' },
  G: { statt: ['K'], name: 'das „g“', tipp: 'Die Stimme bleibt bis zum Ende an. Sonst wird aus „bag“ ein „back“.' },
};

export interface Worturteil {
  wort: string;
  /** gut: klar gesprochen, laut: ein Laut klingt anders, anders: das Wort war nicht zu erkennen */
  urteil: 'gut' | 'laut' | 'anders';
}
export interface Ausspracheurteil {
  worte: Worturteil[];
  /** Höchstens zwei Hinweise, der deutlichste zuerst */
  hinweise: { wort: string; name: string; tipp: string }[];
  /** Anteil der Wörter, die zu erkennen waren, 0 bis 1 */
  anteil: number;
}

/** Einzelne kurze Wörter erkennt das Modell auch bei perfekter Aussprache oft nicht. Dann ist kein Urteil besser als ein falsches. */
export const beurteilbar = (worte: [string, string][]): boolean => worte.flatMap(([, l]) => l.split(' ').filter(Boolean)).length >= 7;

/** @param worte Schreibweise und Laute, wie sie zu jeder Aufnahme mitgeliefert werden: ["think", "TH IH NG K"] */
export function urteilen(worte: [string, string][], werte: Lautwert[]): Ausspracheurteil {
  let i = 0;
  const hinweise: { wort: string; name: string; tipp: string; wert: number }[] = [];
  const urteile = worte.map(([wort, l]): Worturteil => {
    const n = l.split(' ').filter(Boolean).length;
    const teil = werte.slice(i, (i += n));
    const wichtig = teil.filter((x) => !(x.soll === 'R' && x.gehoert === ''));
    const falsch = wichtig.filter((x) => x.wert < SCHWELLE);
    if (wichtig.length && falsch.length > wichtig.length / 2 && falsch.length > 1) return { wort, urteil: 'anders' };
    const treffer = falsch.flatMap((x) => (REGELN[x.soll]?.statt.includes(x.gehoert) ? [{ wort: sauber(wort), name: REGELN[x.soll]!.name, tipp: REGELN[x.soll]!.tipp, wert: x.wert }] : []));
    hinweise.push(...treffer);
    return { wort, urteil: treffer.length ? 'laut' : 'gut' };
  });
  const einmalig = hinweise.sort((a, b) => a.wert - b.wert).filter((h, k, alle) => alle.findIndex((x) => x.name === h.name) === k);
  return { worte: urteile, hinweise: einmalig.slice(0, 2).map(({ wort, name, tipp }) => ({ wort, name, tipp })), anteil: urteile.length ? urteile.filter((w) => w.urteil !== 'anders').length / urteile.length : 0 };
}
const sauber = (w: string): string => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
