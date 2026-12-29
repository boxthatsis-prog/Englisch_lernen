import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { abgleichen, glatt, langformen, pruefen, pruefenDeutsch, verstanden, zahlwort } from '../../src/kern/antwort';
import { STUFEN, type Lektion } from '../../src/kern/inhalt';

const lektionen: [string, Lektion][] = STUFEN.flatMap((s) => readdirSync(`inhalte/${s}`).sort().map((d): [string, Lektion] => [`${s}/${d}`, JSON.parse(readFileSync(`inhalte/${s}/${d}`, 'utf8'))]));
const bekannt = new Set(lektionen.flatMap(([, l]) => [...l.woerter.flatMap((w) => [w.en, w.satz]), ...l.dialog.zeilen.map((z) => z.en), ...l.lesen.absaetze].flatMap((t) => glatt(t).split(' '))));
const urteil = (a: string, ...l: string[]) => pruefen(a, l, bekannt).urteil;

describe('englische Antworten', () => {
  it('nimmt Kurz- und Langformen, Groß- und Kleinschreibung und Satzzeichen gleich', () => {
    expect(urteil("i'm new here", 'I am new here.')).toBe('richtig');
    expect(urteil('I am new here!', "I'm new here.")).toBe('richtig');
    expect(urteil("She hasn't got a car", 'She has not got a car.')).toBe('richtig');
    expect(urteil('I cannot swim', "I can't swim.")).toBe('richtig');
    expect(urteil("He won't come", 'He will not come.')).toBe('richtig');
    expect(urteil("Don't you like it?", 'Do you not like it?')).toBe('richtig');
    expect(urteil('I’m fine', "I'm fine.")).toBe('richtig');
  });
  it('unterscheidet „is“ und „has“ hinter „’s“', () => {
    expect(urteil("She's got a dog", 'She has got a dog.')).toBe('richtig');
    expect(urteil('She is got a dog', "She's got a dog.", 'She has got a dog.')).toBe('falsch');
    expect(urteil('He has finished', "He's finished.")).toBe('richtig');
    expect(langformen("Tom's car is new")).toContain("tom's car is new");
  });
  it('kennt britische und amerikanische Schreibweise und Zahlen', () => {
    expect(urteil('my favorite color', 'my favourite colour')).toBe('richtig');
    expect(urteil('I have traveled a lot', 'I have travelled a lot.')).toBe('richtig');
    expect(urteil('I organize the meeting', 'I organise the meeting.')).toBe('richtig');
    expect(urteil('She is 28 years old', 'She is twenty-eight years old.')).toBe('richtig');
    expect(zahlwort(342)).toBe('three hundred and forty two');
    expect(urteil('at 7:30', 'at 7.30')).not.toBe('richtig');
  });
  it('nennt Tippfehler beim Namen, aber keine Grammatikfehler', () => {
    expect(urteil('I am hapyp in Bristol', "I'm happy in Bristol.")).toBe('tippfehler');
    expect(urteil('nieghbour', 'neighbour')).toBe('tippfehler');
    expect(urteil('She live in London', 'She lives in London.')).toBe('falsch');
    expect(urteil('I am happier then you', 'I am happier than you.')).toBe('falsch');
    expect(urteil('He go home', 'He goes home.')).toBe('falsch');
    expect(urteil('good bye', 'goodbye')).toBe('tippfehler');
    expect(urteil('', 'hello')).toBe('falsch');
  });
  it('zeigt, welches Wort nicht passt', () => {
    expect(abgleichen("She's from London.", 'She is in London').map((x) => x.ok)).toEqual([true, false, true]);
    expect(verstanden('This is my friend.', 'this is my friend')).toBe(1);
    expect(verstanden('This is my friend.', 'this is a friend')).toBe(0.75);
  });
});

describe('deutsche Antworten', () => {
  it('lässt Artikel, Umlautschreibung und Klammern gelten', () => {
    expect(pruefenDeutsch('der Schlüssel', ['Schlüssel']).urteil).toBe('richtig');
    expect(pruefenDeutsch('schluessel', ['Schlüssel']).urteil).toBe('richtig');
    expect(pruefenDeutsch('schwer', ['schwer (vom Gewicht)']).urteil).toBe('richtig');
    expect(pruefenDeutsch('Haus', ['Wohnung']).urteil).toBe('falsch');
  });
});

describe('alle Lektionen', () => {
  it('jede eigene Lösung gilt als richtig, und kein Fehlersatz gilt als richtig', () => {
    const schlecht: string[] = [];
    for (const [wo, l] of lektionen) {
      for (const w of l.woerter) for (const a of [w.en, ...(w.auchEn ?? [])]) if (urteil(a, w.en, ...(w.auchEn ?? [])) !== 'richtig') schlecht.push(`${wo} ${a}`);
      l.uebungen.forEach((u, i) => {
        const loesungen = u.t === 'luecke' || u.t === 'umformen' ? u.loesung : u.t === 'uebersetzen' ? u.en : u.t === 'fehler' ? u.richtig : u.t === 'ordnen' ? [u.satz, ...(u.auch ?? [])] : [];
        for (const a of loesungen) if (urteil(a, ...loesungen) !== 'richtig') schlecht.push(`${wo} Übung ${i + 1}: ${a}`);
        if (u.t === 'fehler' && pruefen(u.satz, u.richtig, bekannt, u.satz).urteil !== 'falsch') schlecht.push(`${wo} Übung ${i + 1}: Fehlersatz ${urteil(u.satz, ...u.richtig)}: ${u.satz} | ${u.richtig[0]}`);
        if (u.t === 'umformen' && pruefen(u.satz, u.loesung, bekannt, u.satz).urteil !== 'falsch') schlecht.push(`${wo} Übung ${i + 1}: Aufgabe abschreiben genügt (${urteil(u.satz, ...u.loesung)}): ${u.satz} | ${u.loesung[0]}`);
      });
    }
    expect(schlecht).toEqual([]);
  });
});
