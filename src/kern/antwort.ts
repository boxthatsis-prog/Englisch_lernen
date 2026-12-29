/*
 * Vergleicht getippte oder gesprochene Antworten mit den Lösungen. Eine richtige Antwort als falsch zu werten, schadet dem Lernen,
 * eine falsche durchzuwinken auch. Deshalb: Schreibvarianten gelten, Tippfehler werden benannt, Grammatikfehler nie als Tippfehler abgetan.
 */

export type Urteil = 'richtig' | 'tippfehler' | 'falsch';
export interface Ergebnis {
  urteil: Urteil;
  /** Die Lösung, die der Antwort am nächsten kommt */
  loesung: string;
  /** Lösung Wort für Wort, mit Markierung, was in der Antwort fehlt oder anders ist */
  abgleich: { wort: string; ok: boolean }[];
}

/** Britisch und amerikanisch gelten gleich. */
const SCHREIBWEISEN: [RegExp, string][] = [
  [/\b(col|flav|hon|lab|neighb|behavi|fav|harb|rum|hum|endeav|vap)our/g, '$1or'],
  [/\b(cent|theat|lit|met|kilomet|centimet|fib)re(s?)\b/g, '$1er$2'],
  [/\b(\w{3,})is(e|es|ed|ing|ation|ations|er|ers)\b/g, '$1iz$2'],
  [/\b(\w{3,})ys(e|es|ed|ing)\b/g, '$1yz$2'],
  [/\b(travel|cancel|label|model|signal|fuel|level|counsel|dial)l(ed|ing|er|ers)\b/g, '$1$2'],
  [/\b(def|off|lic|pret)ence/g, '$1ense'],
  [/\bprogramme(s?)\b/g, 'program$1'], [/\bcheque(s?)\b/g, 'check$1'], [/\bgrey\b/g, 'gray'], [/\btyre(s?)\b/g, 'tire$1'], [/\bcatalogue/g, 'catalog'], [/\bdialogue/g, 'dialog'],
  [/\blearnt\b/g, 'learned'], [/\bdreamt\b/g, 'dreamed'], [/\bburnt\b/g, 'burned'], [/\bspelt\b/g, 'spelled'], [/\bspoilt\b/g, 'spoiled'], [/\bleant\b/g, 'leaned'],
  [/\btowards\b/g, 'toward'], [/\bjewellery\b/g, 'jewelry'], [/\bpyjamas\b/g, 'pajamas'], [/\bmum\b/g, 'mom'], [/\bmummy\b/g, 'mommy'], [/\bpractise/g, 'practice'], [/\bpractize/g, 'practice'],
  [/\bfulfil\b/g, 'fulfill'], [/\benrol\b/g, 'enroll'], [/\bageing\b/g, 'aging'], [/\bjudgement/g, 'judgment'], [/\backnowledgement/g, 'acknowledgment'], [/\baeroplane/g, 'airplane'], [/\bsceptic/g, 'skeptic'],
  [/\bok\b/g, 'okay'], [/\bper cent\b/g, 'percent'], [/\be-mail/g, 'email'], [/\balright\b/g, 'all right'], [/\bthanks\b/g, 'thank you'], [/\bhi\b/g, 'hello'],
];
const EINS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const ZEHN = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
/** Zahlen bis 999 als Wörter, so wie sie die Spracherkennung mal als Ziffer, mal als Wort liefert */
export function zahlwort(n: number): string {
  if (n < 20) return EINS[n]!;
  if (n < 100) return ZEHN[Math.floor(n / 10)]! + (n % 10 ? ` ${EINS[n % 10]!}` : '');
  return `${EINS[Math.floor(n / 100)]!} hundred${n % 100 ? ` and ${zahlwort(n % 100)}` : ''}`;
}

/** Kleinschreibung, einheitliche Apostrophe, keine Satzzeichen, Zahlen als Wörter, eine Schreibweise */
export function glatt(text: string, angleichen = true): string {
  let t = text.normalize('NFC').toLowerCase().replace(/[‘’ʼ`´]/g, "'").replace(/(\d)[.,](?=\d{3}\b)/g, '$1');
  t = t.replace(/\b(\d{1,3})\b(?![:.,]\d)/g, (m, z: string, i: number) => (/[\d][:.,]$/.test(t.slice(0, i)) ? m : zahlwort(Number(z))));
  t = t.replace(/([\p{L}])-([\p{L}])/gu, '$1 $2').replace(/&/g, ' and ').replace(/%/g, ' percent ').replace(/£/g, ' pound ').replace(/€/g, ' euro ').replace(/\$/g, ' dollar ');
  t = t.replace(/[^\p{L}\p{N}' :.]/gu, ' ').replace(/[.:](?!\d)/g, ' ').replace(/(^|\s)'+|'+(?=\s|$)/g, (m) => (m.trim() ? ' ' : m)).replace(/\s+/g, ' ').trim();
  if (angleichen) for (const [von, nach] of SCHREIBWEISEN) t = t.replace(von, nach);
  return t.replace(/\s+/g, ' ').trim();
}

const UNREGELMAESSIG = new Set('been done gone had made taken given seen known shown written spoken broken chosen driven eaten fallen forgotten got gotten grown heard held kept left lost met paid put read said sent set shut sold spent stood taught thought told understood won bought brought built caught come become found felt begun drunk sung swum run cut hit let hurt cost led laid lain risen worn torn sworn stolen frozen hidden bitten'.split(' '));
const ZWISCHEN = new Set(['not', 'just', 'already', 'never', 'always', 'ever', 'also', 'only', 'really', 'finally', 'recently']);

/** Jedes Wort mit allen Langformen, für die es stehen kann. „She's“ kann „she is“ sein, „she has“ oder ein besitzendes „'s“. */
function deutungen(w: string[]): string[][] {
  return w.map((x, i) => {
    const folge = w.slice(i + 1).find((y) => !ZWISCHEN.has(y)) ?? '';
    const partizip = /ed$/.test(folge) || UNREGELMAESSIG.has(folge);
    let m: RegExpExecArray | null;
    if (x === 'cannot' || x === "can't") return ['can not'];
    if (x === "let's") return ['let us'];
    if (x === "won't") return ['will not'];
    if (x === "shan't") return ['shall not'];
    if ((m = /^(.+)n't$/.exec(x)) && x !== "ain't") return [`${m[1]} not`];
    if ((m = /^(.+)'(re|m|ve|ll)$/.exec(x))) return [`${m[1]} ${{ re: 'are', m: 'am', ve: 'have', ll: 'will' }[m[2]!]!}`];
    if ((m = /^(.+)'d$/.exec(x))) return folge === 'better' ? [`${m[1]} had`] : partizip ? [`${m[1]} had`, `${m[1]} would`] : [`${m[1]} would`];
    if ((m = /^(.+)'s$/.exec(x))) return folge === 'got' || folge === 'been' ? [`${m[1]} has`] : [x, `${m[1]} is`, ...(partizip ? [`${m[1]} has`] : [])];
    return [x];
  });
}
/** Alle Kombinationen, der Reihe nach je Wort */
const kombinieren = (d: string[][]): string[][] => d.reduce<string[][]>((l, arten) => l.flatMap((v) => arten.map((a) => [...v, a])).slice(0, 128), [[]]);

/** Alle Langformen, für die ein Text stehen kann */
export function langformen(text: string): string[] {
  const w = glatt(text).split(' ').filter(Boolean);
  // „do you not“ und „don't you“ sind verschieden gestellt, aber gleich richtig: Frageform angleichen.
  return [...new Set(kombinieren(deutungen(w)).map((v) => v.join(' ').replace(/\b(do|does|did|is|are|was|were|have|has|had|can|could|will|would|should) not (i|you|he|she|it|we|they)\b/g, '$1 $2 not')))];
}

/** Zusätze in Klammern gehören nicht zur Antwort. */
const ohneKlammer = (t: string): string => t.replace(/\s*\([^)]*\)/g, '').trim();
const deutschGlatt = (t: string): string =>
  ohneKlammer(t).normalize('NFC').toLowerCase().replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(der|die|das|ein|eine|einen|zu|sich) (?=\S)/, '').replace(/^sich (?=\S)/, '');

/** Abstand nach Damerau und Levenshtein: vertauschte Nachbarn zählen als ein Fehler. */
export function abstand(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const k = a[i - 1] === b[j - 1] ? 0 : 1;
      let w = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + k);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) w = Math.min(w, d[i - 2]![j - 2]! + 1);
      d[i]![j] = w;
    }
  return d[a.length]![b.length]!;
}

/** Endungen, die Grammatik tragen: „live“ statt „lives“ ist kein Tippfehler. */
const nurEndung = (a: string, b: string): boolean => {
  const [k, l] = a.length < b.length ? [a, b] : [b, a];
  const rest = l.startsWith(k) ? l.slice(k.length) : l.startsWith(k.slice(0, -1)) ? l.slice(k.length - 1) : null;
  return rest !== null && /^(s|es|d|ed|ing|'s|r|er|est|ly|n|en|ies|ied)$/.test(rest);
};

/** Längste gemeinsame Wortfolge: Welche Wörter der Lösung stehen in der Antwort? */
function treffer(loesung: string[], antwort: string[]): boolean[] {
  const t = Array.from({ length: loesung.length + 1 }, () => Array<number>(antwort.length + 1).fill(0));
  for (let i = loesung.length - 1; i >= 0; i--) for (let j = antwort.length - 1; j >= 0; j--) t[i]![j] = loesung[i] === antwort[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
  const ok = Array<boolean>(loesung.length).fill(false);
  for (let i = 0, j = 0; i < loesung.length && j < antwort.length; ) {
    if (loesung[i] === antwort[j]) {
      ok[i++] = true;
      j++;
    } else if (t[i + 1]![j]! >= t[i]![j + 1]!) i++;
    else j++;
  }
  return ok;
}

/** Vergleicht sichtbare Wörter der Lösung mit der Antwort. Kurzformen zählen als getroffen, wenn ihre Langform vorkommt. */
export function abgleichen(loesung: string, antwort: string): { wort: string; ok: boolean }[] {
  const sicht = ohneKlammer(loesung).split(/\s+/).filter(Boolean);
  // Ein sichtbares Wort kann mehrere ergeben, „twenty-eight“ zum Beispiel zwei.
  const stuecke = sicht.map((x) => glatt(x).split(' ').filter(Boolean));
  const herkunft = stuecke.flatMap((s, i) => s.map(() => i));
  const formen = kombinieren(deutungen(glatt(antwort).split(' ').filter(Boolean))).map((v) => v.join(' ').split(' '));
  let bestes: boolean[] = [];
  let meiste = -1;
  for (const v of kombinieren(deutungen(stuecke.flat()))) {
    const teile = v.flatMap((x, i) => x.split(' ').map((wort) => ({ wort, i: herkunft[i]! })));
    for (const form of formen) {
      const ok = treffer(teile.map((x) => x.wort), form);
      const n = ok.filter(Boolean).length / Math.max(1, teile.length);
      if (n <= meiste) continue;
      meiste = n;
      bestes = sicht.map((_, i) => teile.every((x, k) => x.i !== i || ok[k]));
    }
  }
  return sicht.map((wort, i) => ({ wort, ok: bestes[i] ?? false }));
}

const wortzahl = (t: string) => t.split(' ').length;

/**
 * Prüft eine englische Antwort. `bekannt` sind Wörter, die es im Englischen gibt (aus den Lektionen): Wer „then“ statt „than“ schreibt,
 * hat ein anderes Wort benutzt und sich nicht vertippt. `verboten` ist der Satz aus der Aufgabe: Ihn abzuschreiben, ist nie die Lösung.
 */
export function pruefen(antwort: string, loesungen: string[], bekannt: ReadonlySet<string> = new Set(), verboten?: string): Ergebnis {
  const meine = langformen(antwort);
  if (verboten !== undefined && glatt(antwort, false) === glatt(verboten, false)) return { urteil: 'falsch', loesung: loesungen[0] ?? '', abgleich: abgleichen(loesungen[0] ?? '', antwort) };
  for (const l of loesungen) if (langformen(l).some((x) => meine.includes(x))) return { urteil: 'richtig', loesung: l, abgleich: abgleichen(l, antwort) };
  let naechste = loesungen[0] ?? '';
  let kleinster = Infinity;
  for (const l of loesungen)
    for (const [x, m] of [...langformen(l).flatMap((x) => meine.map((m) => [x, m] as const)), [glatt(l, false), glatt(antwort, false)] as const]) {
      const a = abstand(x, m);
      if (a < kleinster) [kleinster, naechste] = [a, l];
      const [lw, mw] = [x.split(' '), m.split(' ')];
      if (lw.length !== mw.length) continue;
      const anders = lw.flatMap((w, i) => (w === mw[i] ? [] : [[w, mw[i]!] as const]));
      const vertippt = anders.length <= Math.max(1, Math.floor(lw.length / 6)) && anders.every(([w, n]) => w.length >= 4 && abstand(w, n) <= (w.length >= 9 ? 2 : 1) && !bekannt.has(n) && !nurEndung(w, n));
      if (vertippt) return { urteil: 'tippfehler', loesung: l, abgleich: abgleichen(l, antwort) };
    }
  // Mit falsch zusammengesetzten oder getrennten Wörtern („good bye“) ist die Antwort trotzdem gemeint.
  for (const l of loesungen) if (wortzahl(glatt(l)) <= 4 && glatt(l).replace(/ /g, '') === glatt(antwort).replace(/ /g, '')) return { urteil: 'tippfehler', loesung: l, abgleich: abgleichen(l, l) };
  return { urteil: 'falsch', loesung: naechste, abgleich: abgleichen(naechste, antwort) };
}

/** Prüft eine deutsche Antwort: Artikel, Umlaute und Zusätze in Klammern spielen keine Rolle, mehrere Bedeutungen mit Komma auch nicht. */
export function pruefenDeutsch(antwort: string, loesungen: string[]): Ergebnis {
  const alle = loesungen.flatMap((l) => [l, ...ohneKlammer(l).split(/[,;/]/)]).map((l) => l.trim()).filter(Boolean);
  const meine = [antwort, ...antwort.split(/[,;/]/)].map(deutschGlatt).filter(Boolean);
  const erste = loesungen[0] ?? '';
  const zeigen = (urteil: Urteil, l: string): Ergebnis => ({ urteil, loesung: l, abgleich: l.split(/\s+/).map((wort) => ({ wort, ok: urteil !== 'falsch' })) });
  for (const l of alle) if (meine.includes(deutschGlatt(l))) return zeigen('richtig', l);
  for (const l of alle) {
    const x = deutschGlatt(l);
    if (x.length >= 5 && meine.some((m) => abstand(x, m) <= (x.length >= 10 ? 2 : 1))) return zeigen('tippfehler', l);
  }
  return zeigen('falsch', erste);
}

/** Wie viel eines Satzes wurde verstanden? Für das Nachsprechen, 0 bis 1. */
export function verstanden(soll: string, gehoert: string): number {
  const a = abgleichen(soll, gehoert);
  return a.length ? a.filter((x) => x.ok).length / a.length : 0;
}
