import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { Fassung } from '../../src/kern/inhalt.ts';
import { anfangen, gehe, lektion, rundeLoesen } from './hilfe.ts';

const l = lektion('a1-01');

test('Wörter lernen, Fehler kommen wieder und stehen im Heft', async ({ page: s }) => {
  await anfangen(s, 'Kim');
  await expect(s.getByText(/Good (morning|afternoon|evening), Kim/)).toBeVisible();
  await s.getByRole('button', { name: 'Wörter lernen' }).click();
  await s.getByRole('button', { name: 'Anfangen' }).click();
  await rundeLoesen(s, l, 1);
  await expect(s.getByRole('heading', { name: 'Noch 17 neue Wörter' })).toBeVisible();
  await gehe(s, 'ueben/fehler');
  await expect(s.locator('.heft > li').first()).toBeVisible();
  await gehe(s, 'ueben/wortschatz');
  await expect(s.getByText('8 Wörter')).toBeVisible();
  // Der Stand überlebt ein Neuladen.
  await s.waitForTimeout(600);
  await s.reload();
  await expect(s.getByText('8 Wörter')).toBeVisible();
});

test('Dialog, Grammatik und Lesen führen zum Abschluss', async ({ page: s }) => {
  await anfangen(s);
  await gehe(s, 'lektion/a1-01/dialog');
  await s.getByRole('button', { name: 'Text zeigen' }).click();
  await expect(s.getByText(l.dialog.zeilen[0]!.en).first()).toBeVisible();
  await s.getByRole('button', { name: 'Zu den Fragen' }).click();
  await rundeLoesen(s, l);
  await gehe(s, 'lektion/a1-01/grammatik');
  await s.getByRole('button', { name: /Übungen dazu/ }).click();
  await rundeLoesen(s, l);
  await expect(s.getByText(`${l.uebungen.length} von ${l.uebungen.length}`)).toBeVisible();
  await gehe(s, 'lektion/a1-01/lesen');
  await s.getByRole('button', { name: 'Zu den Fragen' }).click();
  await rundeLoesen(s, l);
  await gehe(s, 'lektion/a1-01');
  await expect(s.locator('.schritte li.fertig')).toHaveCount(3);
});

test('Abschlusstest wertet und merkt sich das Ergebnis', async ({ page: s }) => {
  await anfangen(s);
  await gehe(s, 'lektion/a1-01/test');
  await s.getByRole('button', { name: 'Test starten' }).click();
  await rundeLoesen(s, l);
  // Zwei Diktate bleiben leer, zwei Höraufgaben sind geraten: Zwölf von sechzehn sind sicher richtig.
  await expect(s.getByRole('heading', { name: 'Lektion bestanden' })).toBeVisible();
  await gehe(s, 'heute');
  await expect(s.getByRole('heading', { name: lektion('a1-02').titel })).toBeVisible();
});

/** Beantwortet den Standtest. `kann` sagt je Stufe, ob richtig geantwortet wird. */
async function standtestMachen(s: Page, kann: (stufe: string) => boolean): Promise<void> {
  const stufen = ['a1', 'a2', 'b1', 'b2', 'bu'];
  const lies = <T>(ordner: string) => stufen.map((x) => JSON.parse(readFileSync(new URL(`../../inhalte/${ordner}/${x}.json`, import.meta.url), 'utf8')) as T);
  const fragen = lies<{ frage: string; richtig: number }[]>('einstufung').flatMap((l, i) => l.map((f) => ({ ...f, stufe: stufen[i]! })));
  const texte = lies<Fassung[]>('standtest').flatMap((l, i) => l.map((f) => ({ ...f, stufe: stufen[i]! })));
  for (let i = 0; i < 80; i++) {
    const kopf = s.locator('.standtest h1');
    if (!(await kopf.count())) return;
    const titel = await kopf.innerText();
    const f = fragen.find((x) => x.frage === titel);
    if (f) {
      if (kann(f.stufe)) await s.locator('.option').nth(f.richtig).click();
      else await s.getByRole('button', { name: 'Weiß ich nicht' }).click();
      continue;
    }
    const block = texte.find((t) => titel === `Hören: ${t.hoeren.titel}` || titel === `Lesen: ${t.lesen.titel}`);
    if (block) {
      const l = titel.startsWith('Hören') ? block.hoeren.fragen : block.lesen.fragen;
      if (kann(block.stufe)) for (const [n, q] of l.entries()) await s.locator('.testfrage').nth(n).locator('.option').nth(q.richtig).click();
    } else {
      const satz = await s.locator('.testluecke > span').first().innerText();
      const t = texte.find((x) => x.schreiben[0]!.de === satz)!;
      if (kann(t.stufe)) for (const [n, q] of t.schreiben.entries()) await s.locator('.testluecke input').nth(n).fill(q.loesungen[0]!);
    }
    await s.getByRole('button', { name: 'Weiter', exact: true }).click();
  }
}

test('Standtest führt Könner beim ersten Start nach oben', async ({ page: s }) => {
  await s.goto('');
  await s.getByRole('button', { name: 'Los geht’s' }).click();
  await s.getByRole('button', { name: 'Weiter' }).click();
  await s.getByRole('button', { name: /Standtest machen/ }).click();
  await expect(s.locator('.standtest h1')).toBeVisible();
  await standtestMachen(s, () => true);
  await expect(s.getByRole('heading', { name: 'Dein Stand: Business' })).toBeVisible();
  await s.getByRole('button', { name: 'Hier einsteigen' }).click();
  await expect(s.getByText('Fahrplan für heute')).toBeVisible();
});

test('Standtest misst, merkt sich den Stand, lässt sich unterbrechen und vergleicht mit früher', async ({ page: s }) => {
  await anfangen(s);
  await s.getByRole('link', { name: /Auf welchem Stand bist du/ }).click();
  await s.getByRole('button', { name: 'Test starten' }).click();
  await s.locator('.option').first().click();
  await expect(s.getByText('Frage 2')).toBeVisible();
  await s.getByRole('button', { name: 'Test unterbrechen' }).click();
  // Der Stand überlebt ein Neuladen.
  await s.waitForTimeout(600);
  await s.reload();
  await s.getByRole('button', { name: 'Test fortsetzen' }).click();
  await expect(s.getByText('Frage 2')).toBeVisible();
  await standtestMachen(s, (x) => x === 'a1');
  await expect(s.getByRole('heading', { name: 'Dein Stand: A1' })).toBeVisible();
  await s.getByRole('button', { name: 'Kurs dort fortsetzen' }).click();
  await expect(s.locator('.anzeige')).toContainText('A2');
  await gehe(s, 'standtest/los');
  await expect(s.locator('.standtest h1')).toBeVisible();
  await standtestMachen(s, (x) => x === 'a1' || x === 'a2');
  await expect(s.getByRole('heading', { name: 'Dein Stand: A2' })).toBeVisible();
  await expect(s.getByText('letztes Mal A1')).toHaveCount(4);
  await expect(s.getByRole('table')).toContainText('A1');
  await s.waitForTimeout(600);
  await s.reload();
  await expect(s.getByRole('heading', { name: 'Dein Stand: A2' })).toBeVisible();
});

test('Der Hörtext im Standtest läuft höchstens zweimal', async ({ page: s }) => {
  await anfangen(s);
  await gehe(s, 'standtest/los');
  while (!(await s.getByRole('heading', { name: /^Hören/ }).count())) await s.getByRole('button', { name: 'Weiß ich nicht' }).click();
  await s.getByRole('button', { name: 'Abspielen' }).click();
  await s.getByRole('button', { name: 'Noch einmal hören' }).click({ timeout: 40_000 });
  await expect(s.getByRole('button', { name: 'Zweimal gehört' })).toBeDisabled({ timeout: 40_000 });
  await s.getByRole('button', { name: /Bereich überspringen/ }).click();
  await expect(s.getByRole('heading', { name: /^Lesen/ })).toBeVisible();
});

test('Aufnahmen spielen ab', async ({ page: s }) => {
  await anfangen(s);
  const ton = s.waitForResponse((r) => r.url().endsWith('/ton/a1-01.mp3'));
  await gehe(s, 'lektion/a1-01/dialog');
  expect((await ton).status()).toBe(200);
  await s.getByRole('button', { name: 'Dialog abspielen' }).click();
  await expect(s.locator('.stumm li.spielt')).toHaveCount(1);
  await expect(s.locator('.stumm li').nth(1)).toHaveClass('spielt', { timeout: 15_000 });
});

test('Blitzrunde zählt', async ({ page: s }) => {
  await anfangen(s);
  await gehe(s, 'ueben/blitz');
  await s.clock.install();
  await s.getByRole('button', { name: 'Los', exact: true }).click();
  for (let i = 0; i < 5; i++) {
    const frage = await s.locator('h1.gross').innerText();
    const w = l.woerter.find((x) => x.en === frage || x.de === frage)!;
    await s.locator('.option').filter({ hasText: new RegExp(`^\\d?\\s*${(w.en === frage ? w.de : w.en).replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')}$`) }).click();
  }
  await expect(s.getByText(/5 richtig/)).toBeVisible();
  await s.clock.fastForward(61_000);
  await expect(s.getByRole('heading', { name: 'Neuer Rekord' })).toBeVisible();
});

test('Wer gerade nicht sprechen kann, schreibt weiter und verliert nichts', async ({ page: s }) => {
  await anfangen(s);
  await gehe(s, 'ueben/sprechen');
  await expect(s.getByText('Sprich den Satz nach.', { exact: true })).toBeVisible();
  await s.getByRole('button', { name: 'Kann gerade nicht sprechen' }).click();
  for (let i = 0; i < 2; i++) {
    await expect(s.getByText('Bau den Satz.')).toBeVisible();
    const de = await s.locator('.aufgabe h1').innerText();
    const satz = l.woerter.find((w) => w.satzDe === de)!.satz;
    for (const t of satz.replace(/[.,!?;:“”„"]/g, '').split(/\s+/)) await s.locator('.vorrat button:enabled').filter({ hasText: new RegExp(`^${t.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')}$`, 'i') }).first().click();
    await s.getByRole('button', { name: 'Prüfen' }).click();
    await expect(s.locator('.rueck.richtig')).toBeVisible();
    await s.getByRole('button', { name: 'Weiter' }).click();
  }
});

test('Im Lesetext lässt sich jeder Absatz übersetzen', async ({ page: s }) => {
  const l = lektion('a1-01');
  await anfangen(s);
  await gehe(s, 'lektion/a1-01/lesen');
  await expect(s.locator('.lesetext .deutsch')).toHaveCount(0);
  for (const d of l.lesen.deutsch!) {
    await s.locator('.lesetext').getByRole('button', { name: 'Deutsch' }).first().click();
    await expect(s.getByText(d)).toBeVisible();
  }
});
