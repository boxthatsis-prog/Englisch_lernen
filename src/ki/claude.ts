import Anthropic from '@anthropic-ai/sdk';
import type { KiAnfrage, KiErgebnis, KiModell, Zugang } from './typen.ts';
import { KiFehler, nachStatus } from './fehler.ts';

const STUFEN = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

/** Modelle, für die Anthropic eine automatische Ausweichantwort bei Ablehnung anbietet. */
const MIT_AUSWEICHMODELL = /^claude-(fable-5(-[12])?|opus-5(-[56])?|sonnet-5-[56])$/;

const kunde = (z: Zugang) => new Anthropic({ apiKey: z.schluessel, dangerouslyAllowBrowser: !!z.imBrowser, ...(z.adresse ? { baseURL: z.adresse } : {}) });

function uebersetzen(f: unknown): never {
  if (f instanceof Anthropic.APIUserAbortError) throw f;
  if (f instanceof Anthropic.APIConnectionError) throw new KiFehler('Keine Verbindung zu Claude. Bitte Internetverbindung prüfen.');
  if (f instanceof Anthropic.APIError) throw nachStatus(f.status, 'Claude', f.message);
  throw f;
}

export async function claudeSenden(a: KiAnfrage, z: Zugang, beiText: (t: string) => void, signal: AbortSignal): Promise<KiErgebnis> {
  const nachrichten: Anthropic.Beta.BetaMessageParam[] = a.nachrichten.map((n) => ({
    role: n.rolle === 'nutzer' ? 'user' : 'assistant',
    content: n.text,
  }));
  const ausweichen = MIT_AUSWEICHMODELL.test(a.modell);
  const stufe = STUFEN.find((s) => s === a.aufwand);
  const strom = kunde(z).beta.messages.stream(
    {
      model: a.modell,
      // Nachdenken zählt mit. Alle Modelle mit den beiden höchsten Stufen können bis zu 128.000 Token ausgeben.
      max_tokens: stufe === 'xhigh' || stufe === 'max' ? 128_000 : 64_000,
      system: [{ type: 'text', text: a.system, cache_control: { type: 'ephemeral' } }],
      messages: nachrichten,
      ...(stufe ? { output_config: { effort: stufe } } : {}),
      ...(ausweichen ? { fallbacks: 'default' as const, betas: ['server-side-fallback-2026-07-01'] } : {}),
    },
    { signal },
  );
  strom.on('text', (t) => beiText(t));
  try {
    const m = await strom.finalMessage();
    const text = m.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    const u = m.usage;
    return {
      text,
      ende: m.stop_reason === 'refusal' ? 'abgelehnt' : m.stop_reason === 'max_tokens' ? 'laenge' : 'fertig',
      modell: m.model,
      nutzung: { ein: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), aus: u.output_tokens },
      ...(m.stop_reason !== 'refusal' && m.model !== a.modell && !m.model.startsWith(a.modell) ? { hinweis: `Beantwortet von ${m.model}, weil ${a.modell} die Anfrage abgelehnt hat.` } : {}),
    };
  } catch (f) {
    return uebersetzen(f);
  }
}

export async function claudeModelle(z: Zugang): Promise<KiModell[]> {
  try {
    const l: KiModell[] = [];
    for await (const m of kunde(z).models.list()) {
      if (m.lifecycle === 'retired') continue;
      const e = m.capabilities?.effort;
      l.push({ id: m.id, ...(m.display_name ? { name: m.display_name } : {}), ...(e ? { stufen: e.supported ? STUFEN.filter((s) => e[s]?.supported) : [] } : {}) });
    }
    return l;
  } catch (f) {
    return uebersetzen(f);
  }
}
