import { expect, test, type Page } from '@playwright/test';
import { leererStand, type Stand } from '../../src/kern/stand.ts';
import { auspacken, packen } from '../../src/kern/wolke.ts';
import { Github, TOKEN } from '../github.ts';
import { anfangen, gehe } from './hilfe.ts';

const PASSWORT = 'nur ein Test 123';
async function nachstellen(s: Page, g: Github): Promise<void> {
  // Genau die Kopfzeilen, die GitHub laut Dokumentation erlaubt. Schickt die App mehr, scheitert der Aufruf wie in echt.
  const kopf = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type, If-Match, If-Modified-Since, If-None-Match, If-Unmodified-Since, X-Requested-With', 'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE' };
  await s.route('https://api.github.com/**', async (r) => {
    const q = r.request();
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: kopf });
    const a = g.antworten(q.method(), new URL(q.url()).pathname, (await q.headerValue('authorization')) ?? '', q.postData() ?? '');
    return r.fulfill({ status: a.status, headers: kopf, json: a.json });
  });
}
async function einrichten(s: Page, passwort = PASSWORT): Promise<void> {
  await s.getByRole('button', { name: 'Automatischen Abgleich einrichten' }).click();
  await s.getByLabel('Zugangsschlüssel', { exact: true }).fill(TOKEN);
  await s.getByLabel(/Passwort für den Lernstand/).fill(passwort);
  await s.getByRole('button', { name: 'Einrichten', exact: true }).click();
}
const vomPc = (): Stand => ({ ...leererStand(), profil: { ...leererStand().profil, name: 'Kim', start: 'a2-03', eingestuft: 5, geaendert: 5 }, tage: { '2026-12-01': { pc: { punkte: 50, aufgaben: 20, richtig: 18, sekunden: 600, gesprochen: 0, geschrieben: 0 } } } });

test('ein neues Gerät holt sich den Lernstand beim ersten Start', async ({ page: s }) => {
  const g = new Github();
  g.staende.push(await packen(vomPc(), PASSWORT));
  await nachstellen(s, g);
  await s.goto('');
  await s.getByRole('button', { name: 'Ich lerne schon auf einem anderen Gerät' }).click();
  await einrichten(s, 'falsches Passwort');
  await expect(s.getByText('Das Passwort passt nicht zum Lernstand im Repo.')).toBeVisible();
  await s.getByLabel(/Passwort für den Lernstand/).fill(PASSWORT);
  await s.getByRole('button', { name: 'Einrichten', exact: true }).click();
  await expect(s.getByRole('heading', { name: 'Fahrplan für heute' })).toBeVisible();
  // Danach geht es ohne Zutun weiter: Beim nächsten Öffnen kommt, was das andere Gerät inzwischen abgelegt hat.
  await s.waitForTimeout(600);
  const neu = vomPc();
  neu.tage['2026-12-02'] = neu.tage['2026-12-01']!;
  g.staende.push(await packen(neu, PASSWORT));
  await s.reload();
  await expect.poll(() => s.evaluate(() => new Promise((ok) => (indexedDB.open('englisch-werkstatt', 1).onsuccess = (e) => ((e.target as IDBOpenDBRequest).result.transaction('fach').objectStore('fach').get('stand').onsuccess = (x) => ok(Object.keys((x.target as IDBRequest).result.tage).length)))))).toBe(2);
});

test('einrichten, verlassen, löschen und trennen', async ({ page: s }) => {
  const g = new Github();
  await nachstellen(s, g);
  await anfangen(s, 'Kim');
  await gehe(s, 'einstellungen/abgleich');
  await einrichten(s);
  await expect(s.getByText(/Zuletzt abgeglichen: \d\d:\d\d Uhr/)).toBeVisible();
  expect((await auspacken(g.staende[0]!, PASSWORT)).profil.name).toBe('Kim');

  // Beim Verlassen geht das Neue von selbst ins Repo.
  await s.getByLabel('Name', { exact: true }).fill('Kim B.');
  await s.getByLabel('Name', { exact: true }).blur();
  await s.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => g.staende.length).toBe(2);
  expect((await auspacken(g.staende[1]!, PASSWORT)).profil.name).toBe('Kim B.');

  // Der Schlüssel liegt nirgends offen.
  expect(await s.evaluate(() => JSON.stringify(localStorage))).not.toContain('github_pat');

  // Gelöscht heißt gelöscht: Der Abgleich holt den alten Stand nicht zurück, im Repo bleibt er.
  await s.getByRole('button', { name: 'Lernstand auf diesem Gerät löschen' }).click();
  await expect(s.getByText(/wird der automatische Abgleich auf diesem Gerät getrennt/)).toBeVisible();
  await s.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(s.getByRole('button', { name: 'Los geht’s' })).toBeVisible();
  await s.waitForTimeout(600);
  const rufe = g.rufe.length;
  await s.reload();
  await expect(s.getByRole('button', { name: 'Los geht’s' })).toBeVisible();
  await s.waitForTimeout(500);
  expect(g.rufe.length).toBe(rufe);
  expect(g.staende).toHaveLength(2);
});

test('ein abgelaufener Schlüssel wird gemeldet, das Lernen geht weiter', async ({ page: s }) => {
  const g = new Github();
  await nachstellen(s, g);
  await anfangen(s);
  await gehe(s, 'einstellungen/abgleich');
  await einrichten(s);
  await expect(s.getByText(/Zuletzt abgeglichen/)).toBeVisible();
  g.gueltig = false;
  await s.goto('#/heute');
  await s.reload();
  await expect(s.getByText(/Automatischer Abgleich: GitHub lehnt den Zugangsschlüssel ab/)).toBeVisible();
  await expect(s.getByRole('heading', { name: 'Fahrplan für heute' })).toBeVisible();
});
