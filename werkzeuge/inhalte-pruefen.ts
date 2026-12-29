/** Prüft alle Lektionen. Aufruf: node werkzeuge/inhalte-pruefen.ts [stufe] */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pruefen as antwortPruefen } from '../src/kern/antwort.ts';
import { eingesetzt } from '../src/kern/standtest.ts';
import { einstufungSchema, lektionSchema, standtestSchema, STUFEN, type Lektion } from '../src/kern/inhalt.ts';

const wurzel = path.join(import.meta.dirname, '../inhalte');
const nur = process.argv[2];
let fehler = 0;
let hinweise = 0;
const f = (wo: string, was: string) => (fehler++, console.log(`FEHLER  ${wo}: ${was}`));
const h = (wo: string, was: string) => (hinweise++, console.log(`Hinweis ${wo}: ${was}`));
const kern = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const worte = (s: string) => kern(s).split(' ').filter(Boolean);
const SPANNE: Record<string, [number, number]> = { a1: [45, 100], a2: [85, 155], b1: [140, 240], b2: [210, 340], bu: [210, 340] };

function pruefen(l: Lektion, wo: string): void {
  const max = l.stufe === 'b2' || l.stufe === 'bu' ? 17 : 13;
  const gesehen = new Set<string>();
  for (const w of l.woerter) {
    if (gesehen.has(kern(w.en))) f(wo, `Wort doppelt: ${w.en}`);
    gesehen.add(kern(w.en));
    if (worte(w.satz).length > max) h(wo, `Satz zu „${w.en}“ hat ${worte(w.satz).length} Wörter`);
    const erstes = worte(w.en.replace(/\.\.\./g, ' ')).sort((a, b) => b.length - a.length)[0] ?? '';
    if (!kern(w.satz).includes(erstes.slice(0, Math.max(2, Math.min(4, erstes.length - 1))))) h(wo, `Satz zu „${w.en}“ enthält das Wort nicht: ${w.satz}`);
    if (/^(der|die|das|ein|eine) /i.test(w.de) && w.art === 'n') f(wo, `„${w.de}“ ohne Artikel schreiben`);
    if (/^to /.test(w.en) && w.art === 'v') f(wo, `„${w.en}“ ohne „to“ schreiben`);
  }
  const zahl: Record<string, number> = {};
  l.uebungen.forEach((u, i) => {
    const o = `${wo} Übung ${i + 1} (${u.t})`;
    zahl[u.t] = (zahl[u.t] ?? 0) + 1;
    if (u.t === 'wahl') {
      if (u.richtig >= u.optionen.length) f(o, 'richtig zeigt ins Leere');
      if (new Set(u.optionen).size !== u.optionen.length) f(o, 'doppelte Antworten');
    }
    if (u.t === 'luecke' && u.satz.split('___').length !== 2) f(o, 'braucht genau eine Lücke ___');
    if (u.t === 'ordnen') {
      for (const a of u.auch ?? []) if (worte(a).sort().join() !== worte(u.satz).sort().join()) f(o, `„${a}“ hat andere Wörter als der Satz`);
      if (worte(u.satz).length < 3) h(o, 'sehr kurz');
      if ((u.stoerer ?? []).some((s) => /\s/.test(s))) f(o, 'Störer müssen einzelne Wörter sein');
    }
    if (u.t === 'fehler' && u.richtig.some((r) => r === u.satz)) f(o, 'Lösung gleicht dem falschen Satz');
    if (u.t === 'umformen' && u.loesung.some((r) => r === u.satz)) f(o, 'Lösung gleicht der Aufgabe');
  });
  for (const [t, n] of [['luecke', 3], ['ordnen', 3], ['uebersetzen', 4], ['fehler', 2], ['wahl', 3], ['umformen', 1]] as const) if ((zahl[t] ?? 0) < n) f(wo, `nur ${zahl[t] ?? 0} × ${t}, nötig ${n}`);
  for (const [art, fr] of [['Dialog', l.dialog.fragen], ['Lesen', l.lesen.fragen]] as const) {
    fr.forEach((q, i) => new Set(q.optionen).size !== 3 && f(wo, `${art}frage ${i + 1}: doppelte Antworten`));
    if (new Set(fr.map((q) => q.richtig)).size < 2) h(wo, `${art}fragen: Lösung steht immer an derselben Stelle`);
  }
  for (const z of l.dialog.zeilen) if ((z.wer === 'frau' || z.wer === 'mann') && !l.dialog.namen?.[z.wer]) f(wo, `Name für „${z.wer}“ fehlt`);
  if (l.lesen.deutsch ? l.lesen.deutsch.length !== l.lesen.absaetze.length : ['a1', 'a2', 'b1'].includes(l.stufe)) f(wo, 'Lesetext: Jeder Absatz braucht eine Übersetzung');
  const n = worte(l.lesen.absaetze.join(' ')).length;
  const [von, bis] = SPANNE[l.stufe]!;
  if (n < von || n > bis) h(wo, `Lesetext hat ${n} Wörter, vorgesehen ${von} bis ${bis}`);
  const m = worte(l.schreiben.muster).length;
  if (m < l.schreiben.woerter * 0.8 || m > l.schreiben.woerter * 1.6) h(wo, `Mustertext hat ${m} Wörter bei Vorgabe ${l.schreiben.woerter}`);
  if (l.grammatik.tabelle?.zeilen.some((z) => z.length !== l.grammatik.tabelle!.kopf.length)) f(wo, 'Tabelle: Zeilen passen nicht zum Kopf');
}

let lektionen = 0;
let woerter = 0;
let uebungen = 0;
for (const s of STUFEN) {
  if (nur && nur !== s) continue;
  const ordner = path.join(wurzel, s);
  const da = existsSync(ordner) ? readdirSync(ordner).filter((d) => d.endsWith('.json')).sort() : [];
  const stufenworte = new Map<string, string>();
  for (const d of da) {
    const wo = `${s}/${d}`;
    const roh = readFileSync(path.join(ordner, d), 'utf8');
    if (/[\u2013\u2014]/.test(roh)) f(wo, 'Gedankenstrich gefunden, bitte umformulieren');
    let j: unknown;
    try {
      j = JSON.parse(roh);
    } catch (e) {
      f(wo, `kein gültiges JSON: ${(e as Error).message}`);
      continue;
    }
    const r = lektionSchema.safeParse(j);
    if (!r.success) {
      for (const i of r.error.issues.slice(0, 12)) f(wo, `${i.path.join('.')}: ${i.message}`);
      continue;
    }
    if (`${r.data.stufe}/${String(r.data.nr).padStart(2, '0')}.json` !== wo) f(wo, 'stufe oder nr passt nicht zum Dateinamen');
    pruefen(r.data, wo);
    for (const w of r.data.woerter) {
      const v = stufenworte.get(kern(w.en));
      if (v) h(wo, `„${w.en}“ kommt schon in ${v} vor`);
      else stufenworte.set(kern(w.en), wo);
    }
    lektionen++;
    woerter += r.data.woerter.length;
    uebungen += r.data.uebungen.length;
  }
  if (da.length !== 12) h(s, `${da.length} von 12 Lektionen`);
  const st = standtestSchema.safeParse(JSON.parse(readFileSync(path.join(wurzel, 'standtest', `${s}.json`), 'utf8')));
  if (!st.success) for (const i of st.error.issues.slice(0, 8)) f(`standtest/${s}`, `${i.path.join('.')}: ${i.message}`);
  else
    st.data.forEach((x, i) => {
      const wo = `standtest/${s} Fassung ${i + 1}`;
      for (const q of [...x.hoeren.fragen, ...x.lesen.fragen]) if (new Set(q.optionen).size !== 3) f(wo, `doppelte Antworten: ${q.frage}`);
      for (const q of x.schreiben) {
        if (q.satz.split('___').length !== 2) f(wo, `braucht genau eine Lücke: ${q.satz}`);
        for (const l of q.loesungen) for (const a of [l, eingesetzt(q.satz, l)]) if (antwortPruefen(a, [...q.loesungen, ...q.loesungen.map((y) => eingesetzt(q.satz, y))]).urteil !== 'richtig') f(wo, `Lösung wird nicht erkannt: ${a}`);
      }
    });
  const e = path.join(wurzel, 'einstufung', `${s}.json`);
  if (!existsSync(e)) h(s, 'Einstufungsfragen fehlen');
  else {
    const r = einstufungSchema.safeParse(JSON.parse(readFileSync(e, 'utf8')));
    if (!r.success) for (const i of r.error.issues.slice(0, 8)) f(`einstufung/${s}`, `${i.path.join('.')}: ${i.message}`);
    else r.data.forEach((q, i) => new Set(q.optionen).size !== 4 && f(`einstufung/${s}`, `Frage ${i + 1}: doppelte Antworten`));
  }
}
console.log(`\n${lektionen} Lektionen, ${woerter} Wörter, ${uebungen} Übungen. ${fehler} Fehler, ${hinweise} Hinweise.`);
process.exitCode = fehler ? 1 : 0;
