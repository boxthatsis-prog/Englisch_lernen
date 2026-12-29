import type { Aufgabe } from './uebungen.ts';
import { tagSumme, tagVon, type Eigenes, type Schritt, type Stand, type Tag } from './stand.ts';
import { benoten, neueKarte, type Note } from './wiederholung.ts';

/* Änderungen am Lernstand. Jede Funktion liefert einen neuen Stand und lässt den alten unberührt. */

const LEER: Tag = { punkte: 0, aufgaben: 0, richtig: 0, sekunden: 0, gesprochen: 0, geschrieben: 0 };

export function verbuchen(s: Stand, geraet: string, dazu: Partial<Tag>, tag = tagVon()): Stand {
  const alt = s.tage[tag]?.[geraet] ?? LEER;
  const neu = Object.fromEntries(Object.entries(alt).map(([k, v]) => [k, v + (dazu[k as keyof Tag] ?? 0)])) as Tag;
  return { ...s, tage: { ...s.tage, [tag]: { ...s.tage[tag], [geraet]: neu } } };
}

export const karteBenoten = (s: Stand, id: string, note: Note, jetzt = Date.now()): Stand => ({ ...s, karten: { ...s.karten, [id]: benoten(s.karten[id] ?? neueKarte(jetzt), note, jetzt) } });

export const schrittAbschliessen = (s: Stand, lektion: string, schritt: Schritt, prozent: number, jetzt = Date.now()): Stand => {
  const k = `${lektion}/${schritt}`;
  return { ...s, schritte: { ...s.schritte, [k]: { prozent: Math.max(Math.round(prozent), s.schritte[k]?.prozent ?? 0), zeit: jetzt } } };
};

const HOECHSTENS = 400;
/** Ein Fehler ist an seiner Aufgabe zu erkennen: Derselbe Fehler steht nie zweimal im Heft. */
export function fehlerMerken(s: Stand, f: { art: string; frage: string; antwort: string; richtig: string; warum: string; lektion: string }, jetzt = Date.now()): Stand {
  const fehler = { ...s.fehler, [`${f.lektion}/${f.richtig}`.slice(0, 300)]: { ...f, zeit: jetzt, erledigt: 0 } };
  const alle = Object.entries(fehler);
  // Sonst wüchse das Heft ohne Ende. Zuerst gehen die erledigten, dann die ältesten.
  if (alle.length > HOECHSTENS) alle.sort(([, a], [, b]) => Number(!!a.erledigt) - Number(!!b.erledigt) || b.zeit - a.zeit).splice(HOECHSTENS);
  return { ...s, fehler: Object.fromEntries(alle) };
}
export const fehlerErledigen = (s: Stand, id: string, jetzt = Date.now()): Stand => (s.fehler[id] ? { ...s, fehler: { ...s.fehler, [id]: { ...s.fehler[id], erledigt: jetzt } } } : s);

export const eigeneId = (en: string): string => en.trim().toLowerCase();
/** Eigene Wörter bekommen gleich eine Karte und kommen damit in die Wiederholung. */
export function wortMerken(s: Stand, w: Pick<Eigenes, 'en' | 'de' | 'satz' | 'satzDe'>, jetzt = Date.now()): Stand {
  const id = eigeneId(w.en);
  if (!id || !w.de.trim()) return s;
  const da = s.eigene[id];
  const karte = `eigene/${id}`;
  return {
    ...s,
    eigene: { ...s.eigene, [id]: { en: w.en.trim(), de: w.de.trim(), satz: w.satz.trim() || da?.satz || '', satzDe: w.satzDe.trim() || da?.satzDe || '', zeit: jetzt, geloescht: 0 } },
    karten: s.karten[karte] ? s.karten : { ...s.karten, [karte]: neueKarte(jetzt) },
  };
}
/** Gelöschtes bleibt als Vermerk stehen, damit es beim Abgleich mit einem anderen Gerät nicht zurückkommt. */
export const wortLoeschen = (s: Stand, id: string, jetzt = Date.now()): Stand => (s.eigene[id] ? { ...s, eigene: { ...s.eigene, [id]: { ...s.eigene[id], zeit: jetzt, geloescht: jetzt } } } : s);
export const eigeneListe = (s: Stand): (Eigenes & { id: string })[] => Object.entries(s.eigene).filter(([, w]) => w.geloescht < w.zeit || !w.geloescht).map(([id, w]) => ({ ...w, id })).sort((a, b) => b.zeit - a.zeit);

/** Selbst schreiben und sprechen ist schwerer als auswählen und zählt deshalb mehr. */
export const PUNKTE: Record<Aufgabe['art'], number> = { neu: 0, paare: 5, wahl: 5, ordnen: 10, tippen: 10, diktat: 12, sprechen: 12 };

export interface Versuch {
  aufgabe: Aufgabe;
  urteil: 'richtig' | 'tippfehler' | 'falsch';
  antwort: string;
  /** War es der erste Versuch in dieser Runde? Nur der zählt für die Wiederholung. */
  erster: boolean;
  /** Gebrauchte Zeit in Millisekunden */
  dauer: number;
}
const frageText = (a: Aufgabe): string => (a.art === 'diktat' || a.art === 'sprechen' ? a.de : a.art === 'neu' ? a.wort.de : a.art === 'paare' ? '' : a.art === 'wahl' && !a.frage ? (a.ton ?? '') : a.art === 'tippen' && a.verboten ? `${a.auftrag} ${a.frage}` : a.frage);
const loesungText = (a: Aufgabe): string => (a.art === 'wahl' ? a.optionen[a.richtig]! : a.art === 'tippen' || a.art === 'ordnen' ? a.loesungen[0]! : a.art === 'diktat' || a.art === 'sprechen' ? a.text : '');
/** Bei Lücken steht im Fehlerheft der ganze Satz, sonst wäre das einzelne Wort später nicht mehr zu verstehen. */
const ganz = (a: Aufgabe, t: string): string => ((a.art === 'wahl' || (a.art === 'tippen' && a.luecke)) && a.frage.includes('___') ? a.frage.replace('___', t || '…') : t);
/** Unter diesem Namen steht eine falsche Antwort im Fehlerheft. */
export const fehlerId = (a: Aufgabe): string => `${a.lektion}/${ganz(a, loesungText(a))}`.slice(0, 300);

export function versuchVerbuchen(s: Stand, geraet: string, v: Versuch, jetzt = Date.now()): Stand {
  const { aufgabe: a, urteil } = v;
  if (a.art === 'neu') return s;
  const gut = urteil !== 'falsch';
  let n = verbuchen(s, geraet, { aufgaben: 1, richtig: gut ? 1 : 0, punkte: gut ? (v.erster ? PUNKTE[a.art] : 3) : 1, gesprochen: a.art === 'sprechen' ? 1 : 0 }, tagVon(jetzt));
  if (a.karte && v.erster) {
    const schnell = a.art !== 'wahl' && v.dauer < 6000 && urteil === 'richtig';
    // Auswählen ist leichter als wissen: Mehr als „schwer“ gibt es dafür nur bei Karten, die noch ganz neu sind.
    const note: Note = !gut ? 'nochmal' : urteil === 'tippfehler' ? 'schwer' : schnell && (n.karten[a.karte]?.mal ?? 0) > 1 ? 'leicht' : 'gut';
    n = karteBenoten(n, a.karte, note, jetzt);
  }
  if (!gut && v.erster && a.art !== 'paare' && a.art !== 'sprechen')
    n = fehlerMerken(n, { art: a.art === 'wahl' && a.sprache === 'de' ? 'bedeutung' : a.art, frage: frageText(a), antwort: ganz(a, v.antwort), richtig: ganz(a, loesungText(a)), warum: a.warum ?? '', lektion: a.lektion }, jetzt);
  if (gut && v.erster) n = fehlerErledigen(n, fehlerId(a), jetzt);
  return n;
}
/** Der Lernende sagt: Meine Antwort stimmt auch. Dann zählt der Versuch als richtig, und der Eintrag im Fehlerheft ist erledigt. */
export function dochRichtig(s: Stand, vorher: Stand, geraet: string, v: Versuch, jetzt = Date.now()): Stand {
  const n = versuchVerbuchen(vorher, geraet, { ...v, urteil: 'richtig' }, jetzt);
  return { ...s, karten: n.karten, tage: n.tage, fehler: fehlerErledigen(s, fehlerId(v.aufgabe), jetzt).fehler };
}

export const zielErreicht = (s: Stand, tag = tagVon()): boolean => tagSumme(s, tag).sekunden >= s.profil.minuten * 60;
