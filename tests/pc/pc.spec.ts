import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { leererStand, standSchema, type Stand } from '../../src/kern/stand.ts';
import { aufschliessen, verschliessen } from '../../src/kern/umschlag.ts';
import { auspacken } from '../../src/kern/wolke.ts';
import { TOKEN } from '../github.ts';
import { rundeLoesen, lektion } from '../oberflaeche/hilfe.ts';
import { anbieter, expect, gehe, test } from './hilfe.ts';

test('Start, Lernen, Ton und Neustart', async ({ p: { s, app, fehler } }) => {
  await expect(s.getByRole('heading', { name: 'Fahrplan für heute' })).toBeVisible();
  expect(await s.evaluate(() => [crossOriginIsolated, typeof (window as { require?: unknown }).require, location.origin])).toEqual([true, 'undefined', 'app://englisch']);
  await gehe(s, 'lektion/a1-01/dialog');
  await s.getByRole('button', { name: 'Dialog abspielen' }).click();
  await expect(s.locator('.stumm li.spielt')).toHaveCount(1);
  await gehe(s, 'lektion/a1-01/woerter');
  await s.getByRole('button', { name: 'Anfangen' }).click();
  await rundeLoesen(s, lektion('a1-01'));
  await s.waitForTimeout(500);
  await s.reload();
  await gehe(s, 'ueben/wortschatz');
  await expect(s.getByText('8 Wörter')).toBeVisible();
  // Fremde Seiten kommen nicht ins Fenster.
  await s.evaluate(() => void (location.href = 'https://example.com/')).catch(() => undefined);
  await s.waitForTimeout(500);
  expect(s.url()).toContain('app://englisch/');
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
  expect(fehler.filter((f) => !f.includes('example.com'))).toEqual([]);
});

test('KI-Lehrer mit eigenem Anbieter, Modell und Denkaufwand', async ({ p: { s, ordner, fehler } }) => {
  const a = await anbieter(() => 'The simple past is for finished time. „Yesterday I went home.“');
  try {
    await gehe(s, 'lehrer');
    await s.getByRole('button', { name: 'Anderer Anbieter' }).click();
    await s.getByLabel('Adresse').fill(a.adresse);
    await s.getByLabel('API-Schlüssel für Anderer Anbieter').fill('geheim-123456');
    await s.getByRole('button', { name: 'Verbinden' }).click();
    await s.getByRole('combobox', { name: /^Modell/ }).selectOption('lehrer-gross');
    await s.getByRole('button', { name: 'Einverstanden' }).click();
    await s.getByTitle('Modell und Denkaufwand wählen').click();
    await s.getByRole('combobox', { name: /^Modell/ }).selectOption('lehrer-klein');
    await s.getByRole('combobox', { name: /^Denkaufwand/ }).selectOption('low');
    await s.getByRole('button', { name: 'Fertig' }).click();
    await s.getByRole('textbox').last().fill('Wann nehme ich das simple past?');
    await s.keyboard.press('Enter');
    await expect(s.getByText(/The simple past is for finished time/)).toBeVisible();
    expect(a.fragen[0]).toMatchObject({ model: 'lehrer-klein', reasoning_effort: 'low' });
    expect(a.schluessel.at(-1)).toBe('Bearer geheim-123456');
    // Der Schlüssel liegt nicht lesbar auf der Festplatte.
    expect(readFileSync(path.join(ordner, 'schluessel.json'), 'utf8')).not.toContain('geheim-123456');
    expect(fehler).toEqual([]);
  } finally {
    a.zu();
  }
});

test('Unterricht mit Claude Code: Ordner, Auswahl, Auftrag und Mitgenommenes', async ({ p: { s, ordner, fehler } }) => {
  await gehe(s, 'lehrer/claude');
  await s.getByRole('combobox', { name: /^Modell/ }).selectOption('sonnet');
  await s.getByRole('combobox', { name: /^Denkaufwand/ }).selectOption('high');
  await s.getByRole('button', { name: 'Claude Code starten' }).click();
  const schirm = s.locator('.xterm-rows');
  await expect(schirm).toContainText('--model');
  const text = (await schirm.innerText()).replace(/\s/g, '');
  expect(text).toContain('["--model","sonnet","--effort","high"]');
  expect(text).toContain('Englisch-Werkstatt/Unterricht');
  const unterricht = path.join(ordner, 'Englisch-Werkstatt/Unterricht');
  for (const d of ['CLAUDE.md', 'AGENTS.md', 'lernstand.md', 'lektion.md']) expect(existsSync(path.join(unterricht, d)), d).toBe(true);
  expect(readFileSync(path.join(unterricht, 'lektion.md'), 'utf8')).toContain("Hello, I'm Mia");
  await s.getByRole('button', { name: 'Rollenspiel', exact: true }).click();
  await expect(schirm).toContainText('GELESEN');
  // Das neue Wort aus mitgenommen.json steht danach im Wortschatz.
  await gehe(s, 'ueben/wortschatz');
  await s.getByRole('button', { name: /Eigene \(/ }).click();
  await expect(s.getByText('kettle', { exact: true })).toBeVisible();
  // Der Unterricht läuft beim Seitenwechsel weiter und lässt sich beenden.
  await gehe(s, 'lehrer/claude');
  await expect(schirm).toContainText('GELESEN');
  await s.getByRole('button', { name: 'Beenden' }).click();
  await expect(s.getByRole('button', { name: 'Wieder starten' })).toBeVisible();
  expect(fehler).toEqual([]);
});

test('Codex: Modelle kommen vom Programm selbst', async ({ p: { s } }) => {
  await gehe(s, 'lehrer/codex');
  await s.getByRole('combobox', { name: /^Modell/ }).selectOption('gpt-test-codex');
  await s.getByRole('combobox', { name: /^Denkaufwand/ }).selectOption('high');
  await s.getByRole('button', { name: 'Codex starten' }).click();
  await expect(s.locator('.xterm-rows')).toContainText('gpt-test-codex');
  await expect(s.locator('.xterm-rows')).toContainText('high');
});

test('Abgleich mit dem Handy im WLAN', async ({ p: { s } }) => {
  await gehe(s, 'einstellungen/abgleich');
  await s.getByRole('button', { name: 'Abgleich starten' }).click();
  const code = await s.locator('.abgleichcode dd').last().innerText();
  const handy: Stand = { ...leererStand(), tage: { '2026-12-01': { handy: { sekunden: 600, punkte: 50, aufgaben: 20, richtig: 18, gesprochen: 3, geschrieben: 0 } } } };
  const rufen = async (c: string) => fetch('http://127.0.0.1:47110/abgleich', { method: 'POST', body: await verschliessen(JSON.stringify(standSchema.parse(handy)), c, 'hin') });
  expect((await rufen('ABCDEFGHJK')).status).toBe(403);
  const r = await rufen(code);
  expect(r.status).toBe(200);
  const gemeinsam = standSchema.parse(JSON.parse(await aufschliessen(await r.text(), code, 'zurueck')));
  expect(Object.keys(gemeinsam.tage)).toContain('2026-12-01');
  await expect(s.getByText('PC und Handy haben jetzt denselben Lernstand.')).toBeVisible();
  await expect(fetch('http://127.0.0.1:47110/abgleich')).rejects.toThrow();
});

test('Automatischer Abgleich über GitHub, mit Übergabe ans Handy', async ({ p: { app, s, ordner }, github: { g } }) => {
  await gehe(s, 'einstellungen/abgleich');
  await s.getByRole('button', { name: 'Automatischen Abgleich einrichten' }).click();
  await s.getByLabel('Zugangsschlüssel', { exact: true }).fill(TOKEN);
  await s.getByLabel(/Passwort für den Lernstand/).fill('nur ein Test 123');
  await s.getByRole('button', { name: 'Einrichten', exact: true }).click();
  await expect(s.getByText(/Zuletzt abgeglichen: \d\d:\d\d Uhr/)).toBeVisible();
  expect(g.staende).toHaveLength(1);
  expect(readFileSync(path.join(ordner, 'schluessel.json'), 'utf8')).not.toContain(TOKEN);

  // Das Handy bekommt den Zugang beim Abgleich im WLAN mit.
  await s.getByRole('button', { name: 'Abgleich starten' }).click();
  const code = await s.locator('.abgleichcode dd').last().innerText();
  const r = await fetch('http://127.0.0.1:47110/abgleich', { method: 'POST', body: await verschliessen(JSON.stringify(leererStand()), code, 'hin') });
  expect((JSON.parse(await aufschliessen(await r.text(), code, 'zurueck')) as { wolke: object }).wolke).toEqual({ repo: 'lernende/englisch-lernstand', schluessel: TOKEN, passwort: 'nur ein Test 123' });
  await expect(s.getByText('PC und Handy haben jetzt denselben Lernstand.')).toBeVisible();

  // Beim Schließen geht der letzte Stand noch ins Repo.
  await s.getByLabel('Name', { exact: true }).fill('Kim B.');
  await s.getByLabel('Name', { exact: true }).blur();
  const zu = app.waitForEvent('close');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close());
  await zu;
  expect((await auspacken(g.staende.at(-1)!, 'nur ein Test 123')).profil.name).toBe('Kim B.');
});
