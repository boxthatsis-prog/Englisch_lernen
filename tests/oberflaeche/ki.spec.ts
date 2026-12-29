import { expect, test } from '@playwright/test';
import { anfangen, gehe, kiEinrichten, kiNachstellen, lektion } from './hilfe.ts';

const l = lektion('a1-01');

test('Rollenspiel mit gewähltem Modell und Denkaufwand, Korrektur und Auswertung', async ({ page: s }) => {
  const anfragen = await kiNachstellen(s, (q) =>
    q.system.includes('gesamt')
      ? JSON.stringify({ gesamt: 'Das war gut zu verstehen.', gut: ['Du hast freundlich gegrüßt.'], fehler: [{ falsch: 'I am come from Germany', richtig: 'I come from Germany', warum: 'Ohne „am“.' }], woerter: [{ en: 'neighbour', de: 'Nachbar', satz: 'He is my neighbour.', satzDe: 'Er ist mein Nachbar.' }], tipp: 'Übe die Begrüßung.' })
      : '<antwort>Nice to meet you! Where are you from?</antwort><korrektur><falsch>I am come from Germany</falsch><richtig>I come from Germany</richtig><warum>Ohne „am“.</warum></korrektur><geschafft>1</geschafft>');
  await anfangen(s);
  await gehe(s, 'lektion/a1-01/sprechen');
  await s.getByRole('button', { name: 'Rollenspiel beginnen' }).click();
  await kiEinrichten(s);
  await expect(s.getByText(l.sprechen.start)).toBeVisible();

  // Modell und Denkaufwand lassen sich mitten im Gespräch umstellen.
  await s.getByTitle('Modell und Denkaufwand wählen').click();
  await s.getByRole('combobox', { name: /^Modell/ }).selectOption('claude-sonnet-5-6');
  await s.getByRole('combobox', { name: /^Denkaufwand/ }).selectOption('high');
  await s.getByRole('button', { name: 'Fertig' }).click();
  await expect(s.getByTitle('Modell und Denkaufwand wählen')).toContainText('Hoch');

  await s.getByLabel('Deine Nachricht').fill('Hello! I am come from Germany.');
  await s.getByRole('button', { name: 'Senden' }).click();
  await expect(s.getByText('Nice to meet you! Where are you from?')).toBeVisible();
  await expect(s.locator('.verbesserung')).toContainText('I come from Germany');
  await expect(s.locator('.aufgabenliste li').first()).toHaveClass('fertig');
  expect(anfragen[0]).toMatchObject({ model: 'claude-sonnet-5-6', effort: 'high' });

  await s.getByLabel('Deine Nachricht').fill('I live in Bristol now.');
  await s.getByLabel('Deine Nachricht').press('Enter');
  await s.getByRole('button', { name: 'Gespräch auswerten' }).click();
  await expect(s.getByRole('heading', { name: 'Auswertung' })).toBeVisible();
  await s.getByRole('button', { name: 'Merken' }).click();
  await gehe(s, 'ueben/wortschatz');
  await s.getByRole('button', { name: /Eigene \(/ }).click();
  await expect(s.getByText('neighbour', { exact: true })).toBeVisible();
  await gehe(s, 'lektion/a1-01');
  await expect(s.locator('.schritte li.fertig')).toContainText('Sprechen');
  // Verbrauch und Kosten stehen in den Einstellungen.
  await gehe(s, 'einstellungen/ki');
  await expect(s.getByRole('row', { name: /claude-sonnet-5-6/ })).toBeVisible();
});

test('Text schreiben und korrigieren lassen', async ({ page: s }) => {
  await kiNachstellen(s, () => '```json\n' + JSON.stringify({ gesamt: 'Ein klarer Text.', punkte: l.schreiben.punkte.map((_, i) => i === 0), fehler: [{ falsch: 'I has', richtig: 'I have', warum: 'Bei „I“ steht „have“.' }], verbessert: 'I have a cat.', gut: ['Klare Sätze.'], tipp: 'Übe „have“.' }) + '\n```');
  await anfangen(s);
  await gehe(s, 'lektion/a1-01/schreiben');
  await s.getByLabel('Dein Text').fill('Hello, my name is Kim. I has a cat.');
  await s.getByRole('button', { name: 'Vom Lehrer korrigieren lassen' }).click();
  await kiEinrichten(s);
  await expect(s.locator('.korrektur')).toContainText('I have a cat.');
  await expect(s.locator('.punkte li.fertig')).toHaveCount(1);
  await gehe(s, 'fortschritt');
  await expect(s.getByRole('heading', { name: 'Deine Texte' })).toBeVisible();
});

test('KI schreibt Übungen, kaputte fallen heraus', async ({ page: s }) => {
  const gut = [0, 1, 2, 3].map((i) => ({ t: 'wahl', frage: `She ___ here (${i}).`, optionen: ['is', 'are', 'am'], richtig: 0, warum: 'Bei „she“ steht „is“.' }));
  await kiNachstellen(s, () => JSON.stringify([...gut, { t: 'wahl', frage: 'Keine Lücke', optionen: ['a', 'b'], richtig: 7 }, 'Unsinn']));
  await anfangen(s);
  await gehe(s, 'ueben/ki');
  await kiEinrichten(s);
  await s.getByRole('button', { name: 'Übungen schreiben lassen' }).click();
  for (let i = 0; i < 4; i++) {
    await s.getByRole('button', { name: /^\d?\s*is$/ }).click();
    await s.locator('.rueck .haupt').click();
  }
  await expect(s.getByText('4 von 4')).toBeVisible();
});

test('Falscher Schlüssel und abgelehnte Anfrage werden verständlich gemeldet', async ({ page: s }) => {
  await s.route('https://api.anthropic.com/**', (r) => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } }) : r.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } }));
  await anfangen(s);
  await gehe(s, 'lehrer');
  await s.getByLabel('API-Schlüssel für Claude').fill('sk-ant-falsch');
  await s.getByRole('button', { name: 'Verbinden' }).click();
  await expect(s.locator('.meldung.fehler')).toContainText(/Schlüssel/);
});

test('Ohne KI bleibt der Weg offen', async ({ page: s }) => {
  await anfangen(s);
  await gehe(s, 'lektion/a1-01/schreiben');
  await s.getByLabel('Dein Text').fill('Hello, my name is Kim. I am new here.');
  await s.getByRole('button', { name: 'Mit Mustertext vergleichen' }).click();
  await expect(s.getByRole('heading', { name: 'So könnte es klingen' })).toBeVisible();
  await gehe(s, 'lektion/a1-01/sprechen');
  await s.getByRole('button', { name: 'Rollenspiel beginnen' }).click();
  await expect(s.getByRole('heading', { name: 'Oder ohne KI üben' })).toBeVisible();
});

test('Modell und Denkaufwand sind an jeder Stelle vor der ersten Anfrage wählbar', async ({ page: s }) => {
  test.setTimeout(90_000);
  const anfragen = await kiNachstellen(s, () => 'Gut.');
  await anfangen(s);
  await gehe(s, 'lehrer');
  await kiEinrichten(s);
  // Jede Stelle bekommt eine andere Wahl, sonst bewiese die zweite nur, dass die erste gespeichert ist.
  const waehlen = async (modell: string, aufwand: string) => {
    await s.getByTitle('Modell und Denkaufwand wählen').click();
    await s.getByRole('combobox', { name: /^Modell/ }).selectOption(modell);
    await s.getByRole('combobox', { name: /^Denkaufwand/ }).selectOption(aufwand);
    await s.getByRole('button', { name: 'Fertig' }).click();
  };
  const [opus, sonnet, haiku] = ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'];
  const stellen: [weg: string, modell: string, aufwand: string, los: () => Promise<void>][] = [
    ['lehrer', opus!, 'max', async () => { await s.getByRole('textbox').last().fill('Wann sagt man since?'); await s.getByRole('button', { name: 'Senden' }).click(); }],
    ['lehrer/gespraech', sonnet!, 'low', () => s.getByRole('button', { name: 'Smalltalk' }).click()],
    ['lehrer/text', haiku!, 'high', async () => { await s.getByLabel('Dein Text').fill('I has a cat.'); await s.getByRole('button', { name: 'Prüfen', exact: true }).click(); }],
    ['lektion/a1-01/schreiben', opus!, 'low', async () => { await s.getByLabel('Dein Text').fill('Hello, my name is Kim.'); await s.getByRole('button', { name: 'Vom Lehrer korrigieren lassen' }).click(); }],
    ['ueben/ki', sonnet!, 'max', () => s.getByRole('button', { name: 'Übungen schreiben lassen' }).click()],
  ];
  for (const [weg, modell, aufwand, los] of stellen) {
    await gehe(s, weg);
    await waehlen(modell, aufwand);
    const vorher = anfragen.length;
    await los();
    await expect.poll(() => anfragen.length, { message: weg }).toBeGreaterThan(vorher);
    expect(anfragen[vorher], weg).toMatchObject({ model: modell, effort: aufwand });
  }
});
