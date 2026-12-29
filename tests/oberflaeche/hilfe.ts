import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { Lektion } from '../../src/kern/inhalt.ts';
import { pruefen } from '../../src/kern/antwort.ts';

export const lektion = (id: string): Lektion => JSON.parse(readFileSync(new URL(`../../inhalte/${id.replace('-', '/')}.json`, import.meta.url), 'utf8')) as Lektion;

/** Erster Start ohne Einstufung */
export async function anfangen(s: Page, name = ''): Promise<void> {
  await s.goto('');
  if (name) await s.getByLabel(/Wie heißt du/).fill(name);
  await s.getByRole('button', { name: 'Los geht’s' }).click();
  await s.getByRole('button', { name: '15 Minuten' }).click();
  await s.getByRole('button', { name: 'Weiter' }).click();
  await s.getByRole('button', { name: /Ganz von vorn/ }).click();
  await expect(s.getByRole('heading', { name: 'Fahrplan für heute' })).toBeVisible();
}
export async function gehe(s: Page, weg: string): Promise<void> {
  await s.goto(`#/${weg}`);
  // Zwei Bilder abwarten: Vorher steht noch die alte Seite da, und axe prüfte mitten im Wechsel.
  await s.evaluate(() => new Promise<void>((ok) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => ok())), 30)));
}

/** Alles, was in der Lektion englisch und deutsch zusammengehört */
function wissen(l: Lektion) {
  const paare = [...l.woerter.map((w) => [w.en, w.de] as const), ...l.woerter.map((w) => [w.satz, w.satzDe] as const)];
  return { en: (de: string) => paare.find((p) => p[1] === de)?.[0], de: (en: string) => paare.find((p) => p[0] === en)?.[1], paare };
}
const loesungen = (l: Lektion, frage: string): string[] => {
  for (const u of l.uebungen) {
    if (u.t === 'luecke' && u.satz === frage) return u.loesung;
    if (u.t === 'uebersetzen' && u.de === frage) return u.en;
    if (u.t === 'fehler' && u.satz === frage) return u.richtig;
    if (u.t === 'umformen' && u.satz === frage) return u.loesung;
    if (u.t === 'ordnen' && u.de === frage) return [u.satz];
  }
  const w = l.woerter.filter((x) => x.de === frage);
  return w.map((x) => x.en);
};

/** Löst eine Runde wie jemand, der alles weiß. `falsch` beantwortet die ersten so vielen Aufgaben absichtlich falsch. */
export async function rundeLoesen(s: Page, l: Lektion, falsch = 0): Promise<void> {
  const w = wissen(l);
  for (let i = 0; i < 80; i++) {
    const ende = s.locator('.ergebnis');
    await expect(s.locator('.aufgabe, .ergebnis').first()).toBeVisible();
    if (await ende.isVisible()) return;
    const a = s.locator('.aufgabe');
    if (await a.evaluate((e) => e.classList.contains('neuwort'))) {
      await a.getByRole('button', { name: 'Weiter' }).click();
      continue;
    }
    const auftrag = await a.locator('.auftrag').innerText();
    const jetztFalsch = falsch > 0;
    if (auftrag.startsWith('Was gehört')) {
      const da = await a.locator('.paare > div').first().locator('button').allInnerTexts();
      for (const en of da) {
        await a.locator('.paare > div').first().getByRole('button', { name: en, exact: true }).click();
        await a.locator('.paare > div').last().getByRole('button', { name: w.de(en)!, exact: true }).click();
      }
    } else if (await a.locator('.optionen').count()) {
      const optionen = await a.locator('.option span').allInnerTexts();
      const frage = (await a.locator('h1').count()) ? (await a.locator('h1').innerText()).trim() : '';
      const u = l.uebungen.find((x) => x.t === 'wahl' && x.frage === frage);
      const f = [...l.dialog.fragen, ...l.lesen.fragen].find((x) => x.frage === frage);
      const richtig = u?.t === 'wahl' ? u.optionen[u.richtig]! : f ? f.optionen[f.richtig]! : (w.de(frage) ?? w.en(frage));
      // Bei reinen Höraufgaben steht nichts da: Eine davon stimmt, die Tests raten.
      const nr = richtig ? optionen.indexOf(richtig) : 0;
      await a.locator('.option').nth(jetztFalsch && richtig ? (nr + 1) % optionen.length : nr).click();
    } else if (await a.locator('.vorrat').count()) {
      const satz = loesungen(l, await a.locator('h1').innerText())[0]!;
      const teile = satz.replace(/[.,!?;:“”„"]/g, '').split(/\s+/);
      for (const t of teile) await a.locator('.vorrat button:enabled').filter({ hasText: new RegExp(`^${t.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')}$`, 'i') }).first().click();
      await a.getByRole('button', { name: 'Prüfen' }).click();
    } else if (auftrag.startsWith('Schreib auf, was du hörst')) {
      await a.getByRole('button', { name: 'Weiß ich nicht' }).click();
    } else {
      const frage = (await a.locator('.frage, h1').first().evaluate((e) => Array.from(e.childNodes, (n) => (n.nodeName === 'INPUT' ? '___' : n.textContent)).join(''))).trim();
      const m = loesungen(l, frage);
      expect(m.length, `Keine Lösung zu „${frage}“`).toBeGreaterThan(0);
      await a.locator('input').fill(jetztFalsch ? 'zzz' : m[0]!);
      await a.getByRole('button', { name: 'Prüfen' }).click();
      if (!jetztFalsch) expect(pruefen(m[0]!, m).urteil).toBe('richtig');
    }
    if (jetztFalsch) falsch--;
    await expect(s.locator('.rueck .haupt')).toBeVisible();
    await s.locator('.rueck .haupt').click();
  }
  throw new Error('Die Runde endet nicht.');
}

/** Stellt den KI-Anbieter nach. Es geht nichts ins Netz. */
export async function kiNachstellen(s: Page, antwort: (anfrage: { model: string; system: string; messages: { role: string; content: string }[]; output_config?: { effort?: string } }) => string): Promise<{ model: string; effort: string | undefined; system: string }[]> {
  const l: { model: string; effort: string | undefined; system: string }[] = [];
  await s.route('https://api.anthropic.com/**', async (r) => {
    const kopf = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: kopf });
    if (r.request().url().includes('/v1/models'))
      return r.fulfill({ headers: kopf, json: { data: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'].map((id) => ({ type: 'model', id, display_name: id, created_at: '2026-01-01T00:00:00Z' })), has_more: false, first_id: null, last_id: null } });
    const q = r.request().postDataJSON() as Parameters<typeof antwort>[0];
    const system = typeof q.system === 'string' ? q.system : JSON.stringify(q.system);
    l.push({ model: q.model, effort: q.output_config?.effort, system });
    const text = antwort({ ...q, system });
    const e = (name: string, d: object) => `event: ${name}\ndata: ${JSON.stringify({ type: name, ...d })}\n\n`;
    const body = e('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: q.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 900, output_tokens: 1 } } })
      + e('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
      + (text.match(/[\s\S]{1,40}/g) ?? []).map((t) => e('content_block_delta', { index: 0, delta: { type: 'text_delta', text: t } })).join('')
      + e('content_block_stop', { index: 0 }) + e('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 120 } }) + e('message_stop', {});
    return r.fulfill({ headers: { ...kopf, 'content-type': 'text/event-stream' }, body });
  });
  return l;
}
/** Schlüssel eintragen und zustimmen */
export async function kiEinrichten(s: Page): Promise<void> {
  await s.getByLabel('API-Schlüssel für Claude').fill('sk-ant-api03-nur-ein-test');
  await s.getByRole('button', { name: 'Verbinden' }).click();
  await s.getByRole('button', { name: 'Einverstanden' }).click();
}
