import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bewerten } from '../../src/laute/gop.ts';
import { beurteilbar, urteilen } from '../../src/laute/regeln.ts';

interface Fall { worte: [string, string][]; werte: [string, number][] }
const probe = JSON.parse(readFileSync(new URL('./lautprobe.json', import.meta.url), 'utf8')) as { zeiten: number; breite: number; lp: number[]; richtig: Fall; falsch: Fall };
const rechnen = (f: Fall) => bewerten(new Float32Array(probe.lp), probe.zeiten, probe.breite, f.worte.flatMap(([, l]) => l.split(' ').filter(Boolean)));

describe('Aussprachebewertung', () => {
  it('stimmt mit der Fassung überein, an der gemessen wurde', () => {
    for (const f of [probe.richtig, probe.falsch])
      rechnen(f).forEach((x, i) => expect(Math.abs(x.wert - f.werte[i]![1])).toBeLessThan(0.3));
  });
  it('erkennt den richtigen Satz und lehnt einen anderen ab', () => {
    expect(urteilen(probe.richtig.worte, rechnen(probe.richtig))).toMatchObject({ anteil: 1, hinweise: [] });
    expect(urteilen(probe.falsch.worte, rechnen(probe.falsch)).anteil).toBeLessThan(0.7);
  });
  it('urteilt nicht über einzelne kurze Wörter', () => {
    expect(beurteilbar([['door', 'D AO']])).toBe(false);
    expect(beurteilbar(probe.richtig.worte)).toBe(true);
  });
  it('meldet das deutsche „s“ statt „th“ mit einem Hinweis', () => {
    const u = urteilen([['think', 'TH IH NG K']], [{ soll: 'TH', gehoert: 'S', wert: -9 }, { soll: 'IH', gehoert: 'IH', wert: 5 }, { soll: 'NG', gehoert: 'NG', wert: 5 }, { soll: 'K', gehoert: 'K', wert: 5 }]);
    expect(u.worte[0]!.urteil).toBe('laut');
    expect(u.hinweise[0]!.name).toContain('th');
  });
  it('hält das britische, stumme r nicht für einen Fehler', () => {
    const u = urteilen([['car', 'K AA R']], [{ soll: 'K', gehoert: 'K', wert: 5 }, { soll: 'AA', gehoert: 'AA', wert: 5 }, { soll: 'R', gehoert: '', wert: -20 }]);
    expect(u.worte[0]!.urteil).toBe('gut');
  });
  it('kommt mit einer zu kurzen Aufnahme zurecht', () => {
    expect(urteilen([['hello', 'HH AH L OW']], bewerten(new Float32Array(43 * 2), 2, 43, ['HH', 'AH', 'L', 'OW'])).anteil).toBe(0);
  });
});
