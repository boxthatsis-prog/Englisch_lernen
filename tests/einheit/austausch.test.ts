import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gespraechLesen, jsonLesen, korrekturSchema, uebungenLesen } from '../../src/kern/lehrer.ts';
import { aufschliessen, codeLesen, codeZeigen, neuerCode, verschliessen } from '../../src/kern/umschlag.ts';

vi.mock('electron', () => ({ BrowserWindow: class {}, net: {}, session: {} }));
const { geprueftLaden } = await import('../../src/main/rechnen.ts');

describe('Umschlag für den Abgleich', () => {
  it('geht nur mit dem richtigen Code und in der richtigen Richtung auf', async () => {
    const code = neuerCode();
    const u = await verschliessen('Grüße 👋', code, 'hin');
    expect(await aufschliessen(u, codeZeigen(code).toLowerCase(), 'hin')).toBe('Grüße 👋');
    await expect(aufschliessen(u, code, 'zurueck')).rejects.toThrow('Der Code stimmt nicht.');
    await expect(aufschliessen(u, neuerCode(), 'hin')).rejects.toThrow('Der Code stimmt nicht.');
    await expect(aufschliessen('Unsinn!', code, 'hin')).rejects.toThrow('Der Code stimmt nicht.');
  });
  it('schickt nie zweimal dasselbe', async () => expect(await verschliessen('a', 'ABCDE23456', 'hin')).not.toBe(await verschliessen('a', 'ABCDE23456', 'hin')));
  it('liest den Code auch mit Strich und Leerzeichen', () => expect(codeLesen(' abcde-23456 ')).toBe('ABCDE23456'));
});

describe('Antworten der KI', () => {
  const ganz = '<korrektur><falsch>I go yesterday</falsch><richtig>I went yesterday</richtig><warum>Vergangenheit</warum></korrektur><geschafft>1, 3</geschafft><antwort>Nice! Where did you go?</antwort>';
  it('trennt Antwort, Korrektur und erreichte Ziele', () => expect(gespraechLesen(ganz)).toEqual({ text: 'Nice! Where did you go?', korrektur: { falsch: 'I go yesterday', richtig: 'I went yesterday', warum: 'Vergangenheit' }, geschafft: [1, 3] }));
  it('zeigt beim Eintreffen nie halbe Markierungen', () => {
    for (let i = 0; i <= ganz.length; i++) expect(gespraechLesen(ganz.slice(0, i)).text, ganz.slice(0, i)).not.toMatch(/[<>]/);
  });
  it('nimmt Text ohne Format, wie er ist', () => expect(gespraechLesen('Hello there.').text).toBe('Hello there.'));
  it('verwirft Korrekturen, die nur Satzzeichen ändern', () => expect(gespraechLesen('<korrektur><falsch>yes i do</falsch><richtig>Yes, I do.</richtig><warum>x</warum></korrektur><antwort>Ok</antwort>').korrektur).toBeUndefined());
  it('findet JSON auch im Codeblock und lehnt Unvollständiges ab', () => {
    expect(jsonLesen('Hier:\n```json\n{"gesamt":"Gut.","verbessert":"I am here."}\n```', korrekturSchema)).toMatchObject({ gesamt: 'Gut.', fehler: [] });
    expect(jsonLesen('{"gesamt":"Gut."}', korrekturSchema)).toBeNull();
    expect(jsonLesen('kein JSON', korrekturSchema)).toBeNull();
  });
  it('lässt nur lösbare Übungen durch', () => {
    const gut = { t: 'wahl', frage: 'She ___ here.', optionen: ['is', 'are', 'am'], richtig: 0, warum: 'she is' };
    const l = uebungenLesen(JSON.stringify([gut, { ...gut, richtig: 9 }, { ...gut, optionen: ['is', 'is', 'am'] }, { ...gut, frage: 'ohne Lücke' }, { t: 'fehler', satz: 'She are here.', richtig: ['She are here.'], warum: 'x' }, { t: 'quatsch' }, 7]));
    expect(l).toHaveLength(1);
  });
});

describe('Laden der Sprachmodelle', () => {
  let ordner = '';
  beforeEach(async () => { ordner = await mkdtemp(path.join(tmpdir(), 'modell-')); });
  afterEach(() => rm(ordner, { recursive: true, force: true }));
  const inhalt = Buffer.alloc(300_000, 'x');
  const m = { adresse: 'https://example.invalid/m', groesse: inhalt.length, sha256: createHash('sha256').update(inhalt).digest('hex') };
  const strom = (b: Uint8Array) => async () => new Response(new ReadableStream({ start(c) { for (let i = 0; i < b.length; i += 50_000) c.enqueue(b.subarray(i, i + 50_000)); c.close(); } }));
  const laden = (holen: Parameters<typeof geprueftLaden>[2], signal = new AbortController().signal, melden: (x: number) => void = () => undefined) => geprueftLaden(m, path.join(ordner, 'modell'), holen, signal, melden);

  it('speichert nur, was Größe und Prüfsumme hat', async () => {
    const anteile: number[] = [];
    await laden(strom(inhalt), undefined, (x) => anteile.push(x));
    expect(await readdir(ordner)).toEqual(['modell']);
    expect((await readFile(path.join(ordner, 'modell'))).equals(inhalt)).toBe(true);
    expect(anteile.at(-1)).toBe(1);
  });
  it.each([['verändert', Buffer.alloc(300_000, 'y')], ['zu kurz', inhalt.subarray(9)], ['zu lang', Buffer.alloc(400_000, 'x')]])('verwirft eine Datei, die %s ist', async (_n, b) => {
    await expect(laden(strom(b))).rejects.toThrow('stimmt nicht');
    expect(await readdir(ordner)).toEqual([]);
  });
  it('sagt bei fehlender Verbindung und Serverfehlern, woran es liegt', async () => {
    await expect(laden(() => Promise.reject(new TypeError('fetch failed')))).rejects.toThrow('Keine Verbindung');
    await expect(laden(async () => new Response('', { status: 503 }))).rejects.toThrow('503');
  });
  it('lässt nach dem Abbrechen nichts liegen', async () => {
    const ab = new AbortController();
    await expect(laden(strom(inhalt), ab.signal, () => ab.abort())).rejects.toThrow();
    expect(await readdir(ordner)).toEqual([]);
  });
});
