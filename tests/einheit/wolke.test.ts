import { beforeEach, describe, expect, it } from 'vitest';
import { leererStand, type Stand } from '../../src/kern/stand.ts';
import { auspacken, gleich, KeinNetz, packen, repoFinden, wolkeAbgleichen, zugangSchema } from '../../src/kern/wolke.ts';
import { Github, TOKEN } from '../github.ts';

const tag = (sekunden: number) => ({ punkte: 10, aufgaben: 5, richtig: 4, sekunden, gesprochen: 0, geschrieben: 0 });
const mit = (geraet: string, datum: string): Stand => ({ ...leererStand(), tage: { [datum]: { [geraet]: tag(60) } }, schritte: { [`a1-0${geraet.length}/test`]: { prozent: 80, zeit: 1 } } });
const PC = mit('pc', '2026-12-28');
const HANDY = mit('handy', '2026-12-29');
const z = { repo: 'lernende/englisch-lernstand', schluessel: TOKEN, passwort: 'Käse & Brötchen 12' };

describe('Automatischer Abgleich über GitHub', () => {
  let g: Github;
  beforeEach(() => void (g = new Github()));

  it('bringt PC und Handy auf denselben Stand', async () => {
    await wolkeAbgleichen(PC, z, g.holen);
    const handy = await wolkeAbgleichen(HANDY, z, g.holen);
    const pc = await wolkeAbgleichen(PC, z, g.holen);
    expect(Object.keys(handy.tage).sort()).toEqual(['2026-12-28', '2026-12-29']);
    expect(gleich(pc, handy)).toBe(true);
  });
  it('legt nichts ab, wenn es nichts Neues gibt', async () => {
    const s = await wolkeAbgleichen(PC, z, g.holen);
    await wolkeAbgleichen(s, z, g.holen);
    await wolkeAbgleichen(leererStand(), z, g.holen);
    expect(g.staende).toHaveLength(1);
  });
  it('verliert nichts, wenn beide Geräte gleichzeitig speichern', async () => {
    await wolkeAbgleichen(leererStand(), z, g.holen);
    const fremd = await packen(HANDY, z.passwort);
    g.dazwischen = () => fremd;
    const s = await wolkeAbgleichen(PC, z, g.holen);
    expect(Object.keys(s.tage)).toHaveLength(2);
    expect(gleich(await auspacken(g.staende.at(-1)!, z.passwort), s)).toBe(true);
  });
  it('kommt auch beim allerersten Speichern mit einem zweiten Gerät zurecht', async () => {
    const fremd = await packen(HANDY, z.passwort);
    g.dazwischen = () => fremd;
    expect(Object.keys((await wolkeAbgleichen(PC, z, g.holen)).tage)).toHaveLength(2);
  });
  it('liest auch große Stände, deren Inhalt GitHub gesondert ausliefert', async () => {
    await wolkeAbgleichen(PC, z, g.holen);
    g.grenze = 10;
    expect(Object.keys((await wolkeAbgleichen(HANDY, z, g.holen)).tage)).toHaveLength(2);
    expect(g.rufe.some((r) => r.includes('/git/blobs/'))).toBe(true);
  });
  it('schreibt nichts Lesbares ins Repo', async () => {
    await wolkeAbgleichen({ ...PC, profil: { ...PC.profil, name: 'Testname' } }, z, g.holen);
    const t = g.staende[0]!;
    expect(t).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(Buffer.from(t, 'base64').toString('latin1')).not.toMatch(/Testname|2026-12|karten/);
  });
  it('überschreibt nichts, wenn das Passwort falsch ist', async () => {
    await wolkeAbgleichen(PC, z, g.holen);
    await expect(wolkeAbgleichen(HANDY, { ...z, passwort: 'ein anderes Passwort' }, g.holen)).rejects.toThrow('Das Passwort passt nicht');
    expect(g.staende).toHaveLength(1);
  });
  it('lehnt ein öffentliches Repo ab, bevor etwas dorthin geht', async () => {
    g.privat = false;
    await expect(wolkeAbgleichen(PC, z, g.holen)).rejects.toThrow('öffentlich');
    expect(g.rufe).toEqual(['GET /repos/lernende/englisch-lernstand']);
  });
  it('sagt verständlich, was am Zugang nicht stimmt', async () => {
    await expect(wolkeAbgleichen(PC, { ...z, repo: 'lernende/anderes' }, g.holen)).rejects.toThrow('gilt nicht für das Repo');
    g.darfSchreiben = false;
    await expect(wolkeAbgleichen(PC, z, g.holen)).rejects.toThrow('Read and write');
    g.gueltig = false;
    await expect(wolkeAbgleichen(PC, z, g.holen)).rejects.toThrow('abgelaufen');
  });
  it('erkennt fehlendes Netz und überlastete Server als vorübergehend', async () => {
    await expect(wolkeAbgleichen(PC, z, () => Promise.reject(new TypeError('fetch failed')))).rejects.toBeInstanceOf(KeinNetz);
    await expect(wolkeAbgleichen(PC, z, async () => new Response('', { status: 503 }))).rejects.toBeInstanceOf(KeinNetz);
    await expect(wolkeAbgleichen(PC, z, async () => new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }))).rejects.toBeInstanceOf(KeinNetz);
  });
  it('ergänzt den Kontonamen zum Repo', async () => {
    expect(await repoFinden('englisch-lernstand', TOKEN, g.holen)).toBe('lernende/englisch-lernstand');
    expect(await repoFinden('https://github.com/a/b.git', TOKEN, g.holen)).toBe('a/b');
    expect(zugangSchema.safeParse({ ...z, repo: 'a/b/../c' }).success).toBe(false);
  });
});
