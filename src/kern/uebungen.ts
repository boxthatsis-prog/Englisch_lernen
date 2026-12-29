import type { Lektion, Uebung, Wort } from './inhalt.ts';
import type { Fehler } from './stand.ts';
import { lektionId } from './inhalt.ts';
import { glatt } from './antwort.ts';

/** Eine Aufgabe, wie sie auf dem Bildschirm steht. Aus Lektionen, Wiederholung und Spielen entsteht dieselbe Form. */
export type Aufgabe = {
  id: string;
  /** Karte, deren Wiederholung davon abhängt */
  karte?: string;
  lektion: string;
  warum?: string;
} & (
  | { art: 'neu'; wort: Wort }
  | { art: 'wahl'; auftrag: string; frage: string; ton?: string; optionen: string[]; richtig: number; sprache: 'en' | 'de' }
  | { art: 'tippen'; auftrag: string; frage: string; ton?: string; loesungen: string[]; sprache: 'en' | 'de'; luecke?: boolean; hilfe?: string; verboten?: string }
  | { art: 'ordnen'; auftrag: string; frage: string; teile: string[]; loesungen: string[] }
  | { art: 'diktat'; text: string; de: string }
  | { art: 'sprechen'; text: string; de: string }
  | { art: 'paare'; paare: { en: string; de: string }[] }
);

export type Zufall = () => number;
export function mischen<T>(l: readonly T[], z: Zufall = Math.random): T[] {
  const r = [...l];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(z() * (i + 1));
    [r[i], r[j]] = [r[j]!, r[i]!];
  }
  return r;
}

export const kartenId = (lektion: string, w: Pick<Wort, 'en'>): string => `${lektion}/${w.en}`;
const deAntworten = (w: Wort): string[] => [w.de, ...(w.auchDe ?? [])];
const enAntworten = (w: Wort): string[] => [w.en, ...(w.auchEn ?? [])];

/** Drei falsche Bedeutungen, möglichst derselben Wortart, die nicht auch richtig sein könnten */
export function ablenker(w: Wort, alle: Wort[], feld: 'en' | 'de', n: number, z: Zufall): string[] {
  const tabu = new Set([...deAntworten(w), ...enAntworten(w)].map((x) => glatt(x)));
  const passt = (x: Wort) => x !== w && ![...deAntworten(x), ...enAntworten(x)].some((y) => tabu.has(glatt(y)));
  const l = mischen(alle.filter(passt), z);
  const gleich = l.filter((x) => x.art === w.art);
  return [...new Set([...gleich, ...l].map((x) => x[feld]))].slice(0, n);
}

/** Teilt einen Satz in Bausteine. Satzzeichen fallen weg, sonst verriete der Punkt das letzte Wort. */
export const teile = (satz: string): string[] => satz.replace(/[.,!?;:“”„"]/g, '').split(/\s+/).filter(Boolean);
/** Das erste Wort klein, damit es nicht als Anfang zu erkennen ist, außer es ist immer groß. */
function bausteine(satz: string): string[] {
  const t = teile(satz);
  const erstes = t[0] ?? '';
  if (/^(I|I'\w+|[A-Z]{2,})$/.test(erstes) || EIGENNAMEN.has(erstes.replace(/'s$/, ''))) return t;
  return [erstes.charAt(0).toLowerCase() + erstes.slice(1), ...t.slice(1)];
}
const EIGENNAMEN = new Set('Mia Tom Grace Priya Jack Bristol London Chicago Germany England Britain Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April June July August September October November December Mr Mrs Ms Tidewell Berlin Dresden Helen Biscuit Otto Lena Emma'.split(' '));

export function wortAufgabe(lektion: string, w: Wort, wie: 'erkennen' | 'umgekehrt' | 'hoeren' | 'schreiben' | 'diktat' | 'sprechen', alle: Wort[], z: Zufall = Math.random): Aufgabe {
  const karte = kartenId(lektion, w);
  const kopf = { id: `${karte}#${wie}`, karte, lektion, ...(w.tipp ? { warum: w.tipp } : {}) };
  if (wie === 'schreiben') return { ...kopf, art: 'tippen', auftrag: 'Wie heißt das auf Englisch?', frage: w.de, loesungen: enAntworten(w), sprache: 'en', hilfe: luecken(w) };
  if (wie === 'diktat') return { ...kopf, art: 'diktat', text: w.satz, de: w.satzDe };
  if (wie === 'sprechen') return { ...kopf, art: 'sprechen', text: w.satz, de: w.satzDe };
  const feld = wie === 'umgekehrt' ? 'en' : 'de';
  const optionen = mischen([w[feld], ...ablenker(w, alle, feld, 3, z)], z);
  return {
    ...kopf, art: 'wahl', auftrag: wie === 'umgekehrt' ? 'Wie heißt das auf Englisch?' : wie === 'hoeren' ? 'Hör zu. Was bedeutet das?' : 'Was bedeutet das?',
    frage: wie === 'umgekehrt' ? w.de : wie === 'hoeren' ? '' : w.en, ...(wie === 'umgekehrt' ? {} : { ton: w.en }), optionen, richtig: optionen.indexOf(w[feld]), sprache: feld,
  };
}

/** Beispielsatz mit Lücke als Hilfe, zum Beispiel „Come in, ______.“ */
function luecken(w: Wort): string {
  const i = w.satz.toLowerCase().indexOf(w.en.toLowerCase());
  return i < 0 ? w.satzDe : `${w.satz.slice(0, i)}______${w.satz.slice(i + w.en.length)}`;
}

/** Wörter kennenlernen: in kleinen Gruppen zeigen und gleich mehrmals abfragen, dazwischen immer etwas Abstand. */
export function woerterRunde(l: Lektion, gruppe: Wort[], alle: Wort[], z: Zufall = Math.random): Aufgabe[] {
  const id = lektionId(l);
  const a = (w: Wort, wie: Parameters<typeof wortAufgabe>[2]) => wortAufgabe(id, w, wie, alle, z);
  const aus: Aufgabe[] = [];
  for (let i = 0; i < gruppe.length; i += 4) {
    const vier = gruppe.slice(i, i + 4);
    aus.push(...vier.map((wort): Aufgabe => ({ id: `${kartenId(id, wort)}#neu`, karte: kartenId(id, wort), lektion: id, art: 'neu', wort })));
    aus.push(...mischen(vier, z).map((w) => a(w, z() < 0.5 ? 'hoeren' : 'erkennen')));
    if (vier.length === 4) aus.push({ id: `${id}#paare${i}`, lektion: id, art: 'paare', paare: vier.map(({ en, de }) => ({ en, de })) });
  }
  aus.push(...mischen(gruppe, z).map((w) => a(w, 'schreiben')));
  return aus;
}

export function ausUebung(u: Uebung, lektion: string, nr: number, z: Zufall = Math.random): Aufgabe {
  const kopf = { id: `${lektion}#u${nr}`, lektion, ...(u.warum ? { warum: u.warum } : {}) };
  switch (u.t) {
    case 'wahl': {
      const optionen = mischen(u.optionen, z);
      return { ...kopf, art: 'wahl', auftrag: 'Was passt?', frage: u.frage, optionen, richtig: optionen.indexOf(u.optionen[u.richtig]!), sprache: 'en' };
    }
    case 'luecke':
      return { ...kopf, art: 'tippen', auftrag: 'Ergänze die Lücke.', frage: u.satz, loesungen: u.loesung, sprache: 'en', luecke: true, ...(u.hilfe || u.de ? { hilfe: [u.hilfe, u.de].filter(Boolean).join(' · ') } : {}) };
    case 'ordnen':
      return { ...kopf, art: 'ordnen', auftrag: 'Bau den Satz.', frage: u.de, teile: mischen([...bausteine(u.satz), ...(u.stoerer ?? [])], z), loesungen: [u.satz, ...(u.auch ?? [])] };
    case 'uebersetzen':
      return { ...kopf, art: 'tippen', auftrag: 'Übersetze ins Englische.', frage: u.de, loesungen: u.en, sprache: 'en' };
    case 'fehler':
      return { ...kopf, art: 'tippen', auftrag: 'Hier steckt ein Fehler. Schreib den Satz richtig.', frage: u.satz, loesungen: u.richtig, sprache: 'en', verboten: u.satz };
    case 'umformen':
      return { ...kopf, art: 'tippen', auftrag: u.aufgabe, frage: u.satz, loesungen: u.loesung, sprache: 'en', verboten: u.satz };
  }
}

/** Abschlusstest einer Lektion: quer durch Wörter, Grammatik und Hören */
export function testRunde(l: Lektion, alle: Wort[], z: Zufall = Math.random): Aufgabe[] {
  const id = lektionId(l);
  const u = l.uebungen.map((x, i) => ausUebung(x, id, i, z));
  const w = mischen(l.woerter, z);
  const l1 = [...mischen(u.filter((x) => x.art === 'tippen'), z).slice(0, 5), ...mischen(u.filter((x) => x.art === 'ordnen'), z).slice(0, 2), ...mischen(u.filter((x) => x.art === 'wahl'), z).slice(0, 1)];
  return mischen([...l1, ...w.slice(0, 4).map((x) => wortAufgabe(id, x, 'schreiben', alle, z)), ...w.slice(4, 6).map((x) => wortAufgabe(id, x, 'diktat', alle, z)), ...w.slice(6, 8).map((x) => wortAufgabe(id, x, 'hoeren', alle, z))], z);
}

/** Bei falscher Antwort kommt dieselbe Aufgabe am Ende der Runde noch einmal, Auswahl neu gemischt. */
export function nochmal(a: Aufgabe, z: Zufall = Math.random): Aufgabe {
  if (a.art === 'wahl') {
    const optionen = mischen(a.optionen, z);
    return { ...a, optionen, richtig: optionen.indexOf(a.optionen[a.richtig]!) };
  }
  return a.art === 'ordnen' ? { ...a, teile: mischen(a.teile, z) } : a;
}

/** Wer gerade nicht sprechen kann, baut den Satz aus Bausteinen. Das geht auch in der Bahn und ohne Ton. */
export function ohneSprechen(a: Aufgabe, z: Zufall = Math.random): Aufgabe {
  return a.art === 'sprechen' ? { ...ausUebung({ t: 'ordnen', de: a.de, satz: a.text } as Uebung, a.lektion, 0, z), id: a.id, ...(a.karte ? { karte: a.karte } : {}) } : a;
}

/** Macht aus einem Eintrag im Fehlerheft wieder eine Aufgabe. Wer sie löst, hakt den Eintrag damit ab. */
export function ausFehler(f: Fehler, nr: number, z: Zufall = Math.random): Aufgabe {
  const kopf = { id: `fehler#${nr}`, lektion: f.lektion, ...(f.warum ? { warum: f.warum } : {}) };
  if ((f.art === 'wahl' || f.art === 'bedeutung') && f.antwort && f.antwort !== f.richtig) {
    const optionen = mischen([f.antwort, f.richtig], z);
    const satz = f.frage.includes('___');
    return { ...kopf, art: 'wahl', auftrag: satz ? 'Welcher Satz stimmt?' : 'Was stimmt?', frage: satz ? 'Welcher Satz stimmt?' : f.frage, optionen, richtig: optionen.indexOf(f.richtig), sprache: f.art === 'wahl' ? 'en' : 'de' };
  }
  if (f.art === 'diktat') return { ...kopf, art: 'diktat', text: f.richtig, de: f.frage };
  if (f.art === 'text' || f.art === 'gespraech') return { ...kopf, art: 'tippen', auftrag: 'Das hast du geschrieben oder gesagt. Schreib es richtig.', frage: f.frage, loesungen: [f.richtig], sprache: 'en', verboten: f.frage };
  // Bei Lücken steht im Heft der ganze Satz, deshalb wird hier auch der ganze Satz verlangt.
  return { ...kopf, art: 'tippen', auftrag: f.frage.includes('___') ? 'Schreib den ganzen Satz.' : 'Schreib es auf Englisch.', frage: f.frage, loesungen: [f.richtig], sprache: f.art === 'bedeutung' ? 'de' : 'en' };
}
