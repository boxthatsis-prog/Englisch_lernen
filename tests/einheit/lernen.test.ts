import { describe, expect, it } from 'vitest';
import { pruefen, pruefenDeutsch } from '../../src/kern/antwort.ts';
import { STUFEN } from '../../src/kern/inhalt.ts';
import { aktuelleLektion } from '../../src/kern/kurs.ts';
import { antworten, beginnen, empfehlung } from '../../src/kern/einstufung.ts';
import { dochRichtig, eigeneListe, fehlerId, fehlerMerken, schrittAbschliessen, verbuchen, versuchVerbuchen, wortLoeschen, wortMerken, type Versuch } from '../../src/kern/lernen.ts';
import { leererStand, serie, standSchema, stufenPunkte, tagPlus, tagSumme, zusammenfuehren, type Stand } from '../../src/kern/stand.ts';
import { auswerten, blockBeantwortet, frageBeantwortet, laufBeginnen, testverlauf, ueberspringen, type Bereich, type Lauf } from '../../src/kern/standtest.ts';
import { ausFehler, ausUebung, nochmal, ohneSprechen, testRunde, wortAufgabe, woerterRunde, type Aufgabe } from '../../src/kern/uebungen.ts';
import { abfrage, benoten, faellige, neueKarte, sitzt } from '../../src/kern/wiederholung.ts';
import { alleLektionen, einstufungsFragen, lektion, wuerfel } from './hilfe.ts';

const TAG = 86_400_000;
const JETZT = new Date(2026, 0, 15, 12).getTime();
const HEUTE = '2026-01-15';

/** Was jemand eingeben müsste, der alles weiß */
function loesen(a: Aufgabe): boolean {
  switch (a.art) {
    case 'wahl': return a.richtig >= 0 && new Set(a.optionen).size === a.optionen.length;
    case 'tippen': return a.loesungen.every((l) => (a.sprache === 'de' ? pruefenDeutsch(l, a.loesungen) : pruefen(l, a.loesungen, new Set(), a.verboten)).urteil === 'richtig');
    case 'ordnen': {
      // Aus den Bausteinen muss sich die Lösung legen lassen.
      const da = a.teile.map((t) => t.toLowerCase());
      return a.loesungen.slice(0, 1).every((l) => l.replace(/[.,!?;:“”„"]/g, '').split(/\s+/).filter(Boolean).every((w) => da.splice(da.indexOf(w.toLowerCase()) >>> 0, 1).length === 1));
    }
    case 'diktat': return pruefen(a.text, [a.text]).urteil === 'richtig';
    default: return true;
  }
}

describe('Wiederholung', () => {
  it('holt gekonnte Wörter in wachsenden Abständen zurück und vergessene bald', () => {
    let k = neueKarte(JETZT);
    let zeit = JETZT;
    const abstaende: number[] = [];
    for (let i = 0; i < 7; i++) {
      k = benoten(k, 'gut', zeit);
      abstaende.push((k.faellig - zeit) / TAG);
      zeit = k.faellig;
    }
    expect(abstaende.at(-1)!).toBeGreaterThan(21);
    expect(sitzt(k)).toBe(true);
    const weg = benoten(k, 'nochmal', zeit);
    expect((weg.faellig - zeit) / TAG).toBeLessThan(1);
    expect(weg.vergessen).toBe(1);
    expect(sitzt(weg)).toBe(false);
  });
  it('fragt erst zum Erkennen, dann zum Schreiben, und ohne Mikrofon nie zum Sprechen', () => {
    let k = neueKarte(JETZT);
    expect(abfrage(k, { ton: true, mikrofon: true })).toBe('erkennen');
    k = benoten(k, 'gut', JETZT);
    expect(abfrage(k, { ton: true, mikrofon: true })).toBe('schreiben');
    const arten = Array.from({ length: 6 }, (_, i) => abfrage({ ...k, stabil: 30, mal: i + 3 }, { ton: true, mikrofon: false }));
    expect(new Set(arten)).toEqual(new Set(['schreiben', 'hoeren']));
  });
  it('zeigt nur Fälliges', () => {
    const k = neueKarte(JETZT);
    expect(faellige([{ karte: { ...k, faellig: JETZT + 1 } }, { karte: { ...k, faellig: JETZT - TAG } }], JETZT)).toHaveLength(1);
  });
});

describe('Einstufung', () => {
  const fragen = einstufungsFragen();
  const lauf = (kann: (stufe: string) => boolean) => {
    let e = beginnen(fragen, wuerfel());
    let n = 0;
    while (!e.fertig && n++ < 60) e = antworten(e, kann(e.stufe), fragen, wuerfel(n));
    return { e, n };
  };
  it('beginnt ohne Vorkenntnisse ganz vorn und hört früh auf', () => {
    const { e, n } = lauf(() => false);
    expect(empfehlung(e)).toBe('a1-01');
    expect(n).toBeLessThanOrEqual(3);
  });
  it.each([['a1', 'a2-01'], ['a2', 'b1-01'], ['b1', 'b2-01'], ['b2', 'bu-01']])('wer %s kann, beginnt bei %s', (bis, start) => {
    expect(empfehlung(lauf((s) => STUFEN.indexOf(s as 'a1') <= STUFEN.indexOf(bis as 'a1')).e)).toBe(start);
  });
  it('kommt auch bei Alleskönnern zum Ende', () => expect(lauf(() => true).e.fertig).toBe(true));
});

describe('Standtest', () => {
  const fragen = einstufungsFragen();
  /** Jemand, der in jedem Bereich alle Stufen bis zu einer Grenze beherrscht (0 = keine, 5 = alle) */
  const lauf = (kann: Record<Bereich, number>, ohneTon = false): Lauf => {
    let l = laufBeginnen(fragen, 0, JETZT, wuerfel());
    for (let n = 0; !l.fertig && n < 80; n++) {
      const weiss = (s: string) => STUFEN.indexOf(s as 'a1') < kann[l.bereich];
      l = l.bereich === 'sprache' ? frageBeantwortet(l, weiss(l.sprache.stufe), fragen, wuerfel(n)) : ohneTon && l.bereich === 'hoeren' ? ueberspringen(l) : blockBeantwortet(l, weiss(l.stufe) ? 4 : 1, weiss(l.stufe) ? [] : ['etwas']);
    }
    return l;
  };
  const namen = ['', ...STUFEN];
  it('findet in jedem Bereich die Grenze, egal wie weit die Bereiche auseinanderliegen', () => {
    for (let a = 0; a <= 5; a++) for (let b = 0; b <= 5; b++) for (let c = 0; c <= 5; c++) {
      const l = lauf({ sprache: a, hoeren: b, lesen: c, schreiben: a });
      const t = auswerten(l, JETZT);
      expect([l.fertig, t.sprache, t.hoeren, t.lesen, t.schreiben]).toEqual([true, namen[a], namen[b], namen[c], namen[a]]);
      expect(t.gesamt).toBe(namen[[a, b, c, a].sort()[1]!]);
      expect(t.einstieg).toMatch(/^(a1|a2|b1|b2|bu)-(01|05|07)$/);
    }
  });
  it('dauert bei gleichmäßigem Können 15 bis 51 Antworten', () => expect([0, 1, 2, 3, 4, 5].map((n) => lauf({ sprache: n, hoeren: n, lesen: n, schreiben: n }).gestellt)).toEqual([15, 33, 39, 45, 51, 42]));
  it('steigt nie über einer Grammatik ein, die noch nicht sitzt', () => {
    expect(auswerten(lauf({ sprache: 0, hoeren: 3, lesen: 3, schreiben: 3 })).einstieg).toBe('a1-01');
    expect(auswerten(lauf({ sprache: 4, hoeren: 1, lesen: 1, schreiben: 1 })).einstieg).toBe('a2-01');
  });
  it('kommt ohne Ton aus', () => expect(auswerten(lauf({ sprache: 2, hoeren: 0, lesen: 2, schreiben: 3 }, true))).toMatchObject({ hoeren: 'aus', gesamt: 'a2' }));
  it('bleibt beim Abgleich erhalten, und alte Sicherungen lassen sich noch lesen', () => {
    const [x, y] = [auswerten(lauf({ sprache: 1, hoeren: 1, lesen: 1, schreiben: 1 }), JETZT), auswerten(lauf({ sprache: 2, hoeren: 2, lesen: 2, schreiben: 2 }), JETZT + TAG)];
    const s = zusammenfuehren({ ...leererStand(), standtests: { [x.zeit]: x } }, { ...leererStand(), standtests: { [y.zeit]: y } });
    expect(testverlauf(standSchema.parse(JSON.parse(JSON.stringify(s))).standtests)).toEqual([y, x]);
    const { standtests: _, ...alt } = leererStand();
    expect(standSchema.parse(alt).standtests).toEqual({});
  });
  it('ein neu gewählter Einstieg geht vor die zuletzt offene Lektion', () => {
    const s = schrittAbschliessen(leererStand(), 'a1-01', 'dialog', 100, JETZT);
    expect(aktuelleLektion(s)).toBe('a1-01');
    expect(aktuelleLektion({ ...s, profil: { ...s.profil, start: 'b1-01', eingestuft: JETZT + 1 } })).toBe('b1-01');
  });
});

describe('Übungen aus dem Kurs', () => {
  const lektionen = alleLektionen();
  it('sind in allen 60 Lektionen lösbar', () => {
    expect(lektionen).toHaveLength(60);
    for (const l of lektionen) {
      const id = `${l.stufe}-${String(l.nr).padStart(2, '0')}`;
      const alle = lektionen.filter((x) => x.stufe === l.stufe).flatMap((x) => x.woerter);
      const aufgaben = [...l.uebungen.map((u, i) => ausUebung(u, id, i, wuerfel(i + 1))), ...woerterRunde(l, l.woerter, alle, wuerfel(l.nr)), ...testRunde(l, alle, wuerfel(l.nr + 7))];
      const kaputt = aufgaben.filter((a) => !loesen(a) || !loesen(nochmal(a, wuerfel(3)))).map((a) => `${a.id} ${JSON.stringify(a)}`);
      expect(kaputt).toEqual([]);
    }
  });
  it('lassen sich ohne Sprechen lösen und bleiben bei derselben Karte', () => {
    for (const l of lektionen) for (const w of l.woerter) {
      const a = wortAufgabe(`${l.stufe}-01`, w, 'sprechen', l.woerter, wuerfel());
      const b = ohneSprechen(a, wuerfel());
      expect(b.art).toBe('ordnen');
      expect(b.karte).toBe(a.karte);
      expect(loesen(b), JSON.stringify(b)).toBe(true);
    }
  });
  it('fragen jedes neue Wort mindestens zweimal ab', () => {
    const l = lektion('a1-01');
    const r = woerterRunde(l, l.woerter.slice(0, 8), l.woerter, wuerfel());
    for (const w of l.woerter.slice(0, 8)) expect(r.filter((a) => a.karte === `a1-01/${w.en}` && a.art !== 'neu').length).toBeGreaterThanOrEqual(2);
  });
});

describe('Verbuchen und Fehlerheft', () => {
  const l = lektion('a1-01');
  const alle = l.woerter;
  const aufgaben = [...l.uebungen.map((u, i) => ausUebung(u, 'a1-01', i, wuerfel(i + 1))), ...testRunde(l, alle, wuerfel())];
  const versuch = (aufgabe: Aufgabe, mehr: Partial<Versuch> = {}): Versuch => ({ aufgabe, urteil: 'falsch', antwort: 'blub', erster: true, dauer: 9000, ...mehr });

  it('macht aus jedem Fehler eine lösbare Aufgabe, die ihn wieder abhakt', () => {
    for (const a of aufgaben) {
      const falsch = a.art === 'wahl' ? a.optionen[(a.richtig + 1) % a.optionen.length]! : 'blub';
      const s = versuchVerbuchen(leererStand(), 'pc', versuch(a, { antwort: falsch }), JETZT);
      const [id, f] = Object.entries(s.fehler)[0]!;
      expect(Object.keys(s.fehler)).toHaveLength(1);
      const b = ausFehler(f, 0, wuerfel());
      expect(loesen(b), JSON.stringify(b)).toBe(true);
      expect(fehlerId(b), JSON.stringify([a, b])).toBe(id);
      const danach = versuchVerbuchen(s, 'pc', versuch(b, { urteil: 'richtig' }), JETZT + 1);
      expect(danach.fehler[id]!.erledigt).toBeGreaterThan(0);
    }
  });
  it('zählt nur den ersten Versuch für die Wiederholung', () => {
    const a = aufgaben.find((x) => x.karte)!;
    const s = versuchVerbuchen(leererStand(), 'pc', versuch(a), JETZT);
    const n = versuchVerbuchen(s, 'pc', versuch(a, { urteil: 'richtig', erster: false }), JETZT + 1000);
    expect(n.karten).toEqual(s.karten);
    expect(tagSumme(n, HEUTE)).toMatchObject({ aufgaben: 2, richtig: 1 });
  });
  it('nimmt „Meine Antwort stimmt auch“ vollständig an', () => {
    const a = aufgaben.find((x) => x.karte && x.art === 'tippen')!;
    const vorher = leererStand();
    const v = versuch(a);
    const s = versuchVerbuchen(vorher, 'pc', v, JETZT);
    const n = dochRichtig(s, vorher, 'pc', v, JETZT);
    expect(tagSumme(n, HEUTE)).toMatchObject({ aufgaben: 1, richtig: 1 });
    expect(n.karten[a.karte!]!.vergessen).toBe(0);
    expect(Object.values(n.fehler).every((f) => f.erledigt)).toBe(true);
  });
  it('lässt das Fehlerheft nicht endlos wachsen und behält das Neueste', () => {
    let s = leererStand();
    for (let i = 0; i < 450; i++) s = fehlerMerken(s, { art: 'tippen', frage: `f${i}`, antwort: 'x', richtig: `r${i}`, warum: '', lektion: 'a1-01' }, JETZT + i);
    expect(Object.keys(s.fehler)).toHaveLength(400);
    expect(s.fehler['a1-01/r449']).toBeDefined();
  });
});

describe('Lernstand', () => {
  const tage = (l: string[]): Stand => l.reduce((s, t) => verbuchen(s, 'pc', { aufgaben: 1 }, t), leererStand());
  it('führt zwei Geräte ohne Verlust und in jeder Reihenfolge zusammen', () => {
    let pc = verbuchen(schrittAbschliessen(leererStand(), 'a1-01', 'test', 90, JETZT), 'pc', { aufgaben: 5, punkte: 50 }, HEUTE);
    let handy = verbuchen(schrittAbschliessen(leererStand(), 'a1-01', 'test', 60, JETZT + 5), 'handy', { aufgaben: 3, punkte: 30 }, HEUTE);
    pc = wortMerken(pc, { en: 'invoice', de: 'Rechnung', satz: '', satzDe: '' }, JETZT);
    handy = wortLoeschen(wortMerken(handy, { en: 'Invoice', de: 'Rechnung', satz: '', satzDe: '' }, JETZT), 'invoice', JETZT + 10);
    const ab = zusammenfuehren(pc, handy);
    expect(zusammenfuehren(handy, pc)).toEqual(ab);
    expect(zusammenfuehren(ab, handy)).toEqual(ab);
    expect(standSchema.parse(ab)).toEqual(ab);
    expect(tagSumme(ab, HEUTE)).toMatchObject({ aufgaben: 8, punkte: 80 });
    expect(ab.schritte['a1-01/test']!.prozent).toBe(90);
    // Auf dem Handy gelöscht heißt überall gelöscht.
    expect(eigeneListe(ab)).toEqual([]);
  });
  it('nimmt ein gelöschtes Wort wieder auf, wenn es neu eingetragen wird', () => {
    const s = wortLoeschen(wortMerken(leererStand(), { en: 'deadline', de: 'Frist', satz: '', satzDe: '' }, JETZT), 'deadline', JETZT + 1);
    const neu = wortMerken(s, { en: 'deadline', de: 'Frist', satz: '', satzDe: '' }, JETZT + 2);
    expect(eigeneListe(zusammenfuehren(s, neu))).toHaveLength(1);
  });
  it('zählt die Serie, verzeiht einen freien Tag und nicht zwei', () => {
    const zurueck = (l: number[]) => l.map((n) => tagPlus(HEUTE, -n));
    expect(serie(tage(zurueck([0, 1, 2])), HEUTE)).toBe(3);
    expect(serie(tage(zurueck([1, 2, 3])), HEUTE)).toBe(3);
    expect(serie(tage(zurueck([0, 1, 3, 4, 5, 6, 7])), HEUTE)).toBe(7);
    expect(serie(tage(zurueck([0, 1, 4, 5, 6, 7, 8])), HEUTE)).toBe(2);
    expect(serie(leererStand(), HEUTE)).toBe(0);
  });
  it('rechnet Tage über Monats- und Zeitumstellungsgrenzen richtig', () => {
    expect(tagPlus('2026-03-01', -1)).toBe('2026-02-28');
    expect(tagPlus('2026-03-29', 1)).toBe('2026-03-30');
    expect(tagPlus('2026-10-25', 1)).toBe('2026-10-26');
  });
  it('steigt mit jeder Stufe später auf', () => {
    expect(stufenPunkte(0)).toEqual({ stufe: 1, von: 0, bis: 200 });
    expect(stufenPunkte(200).stufe).toBe(2);
  });
  it('macht dort weiter, wo zuletzt gelernt wurde', () => {
    let s = leererStand();
    s = { ...s, profil: { ...s.profil, start: 'a2-01' } };
    expect(aktuelleLektion(s)).toBe('a2-01');
    s = schrittAbschliessen(s, 'b1-03', 'woerter', 100, JETZT);
    expect(aktuelleLektion(s)).toBe('b1-03');
    s = schrittAbschliessen(s, 'b1-03', 'test', 85, JETZT + 1);
    expect(aktuelleLektion(s)).toBe('b1-04');
  });
});
