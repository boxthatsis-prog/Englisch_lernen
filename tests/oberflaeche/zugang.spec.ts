import { expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import { anfangen, gehe, kiEinrichten, kiNachstellen } from './hilfe.ts';

/* Bedienbar für alle: Kontraste, Beschriftungen und Aufbau nach WCAG 2.2 AA, geprüft mit axe in Hell und Dunkel, und nichts ragt aus dem Bild. */

const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const SEITEN = ['heute', 'standtest', 'standtest/los', 'kurs/a1', 'kurs/b1', 'kurs/bu', 'lektion/a1-01', 'lektion/b2-03', 'lektion/a1-01/woerter', 'lektion/a1-01/dialog', 'lektion/a1-01/grammatik', 'lektion/a2-02/grammatik', 'lektion/a1-01/lesen', 'lektion/a1-01/aussprache', 'lektion/a1-01/schreiben', 'ueben', 'ueben/fehler', 'ueben/wortschatz', 'lehrer', 'fortschritt', 'einstellungen', 'mehr'];

for (const farben of ['light', 'dark'] as const)
  test(`Alle Seiten in ${farben === 'light' ? 'Hell' : 'Dunkel'}`, async ({ page: s }) => {
    test.setTimeout(120_000);
    await s.emulateMedia({ colorScheme: farben, reducedMotion: 'reduce' });
    await kiNachstellen(s, () => '<antwort>Hello there! What did you do today?</antwort><geschafft>0</geschafft>');
    await anfangen(s);
    const pruefen = async (wo: string) => {
      const r = await s.evaluate(async () => {
        const e = await (window as unknown as { axe: { run(o: object): Promise<{ violations: { id: string; nodes: { target: unknown[]; failureSummary: string }[] }[] }> } }).axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] });
        return e.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => `${n.target.join(' ')} ${n.failureSummary.split('\n')[1]?.trim()}`).join(' | ')}`);
      });
      expect.soft(r, wo).toEqual([]);
      expect.soft(await s.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${wo} ist zu breit`).toBeLessThanOrEqual(0);
    };
    await s.addScriptTag({ path: axe });
    for (const w of SEITEN) {
      await gehe(s, w);
      await expect(s.locator('main h1').first()).toBeVisible();
      await expect(s.locator('.laden')).toHaveCount(0);
      await pruefen(w);
    }
    await gehe(s, 'lektion/a1-01/grammatik');
    await s.getByRole('button', { name: /Übungen dazu/ }).click();
    await s.locator('.option').first().click({ timeout: 3000 }).catch(() => s.getByRole('button', { name: 'Weiß ich nicht' }).click());
    await pruefen('Rückmeldung');
    await gehe(s, 'einstellungen/abgleich');
    await s.getByRole('button', { name: 'Automatischen Abgleich einrichten' }).click();
    await pruefen('Automatischer Abgleich');
    await gehe(s, 'lehrer/gespraech');
    await kiEinrichten(s);
    await s.getByRole('button', { name: 'Mein Tag' }).click();
    await expect(s.getByText('Hello there! What did you do today?')).toBeVisible();
    await s.getByTitle('Modell und Denkaufwand wählen').click();
    await pruefen('Gespräch');
  });
