import OpenAI from 'openai';
import { ollamaStufen } from './aufwand.ts';
import type { KiAnfrage, KiErgebnis, KiModell, Zugang } from './typen.ts';
import { anbieterInfo } from './anbieter.ts';
import { aboFehler, KiFehler, nachStatus } from './fehler.ts';

/** „Ultra“ gibt es nur in Codex. */
const stufe = (a: KiAnfrage) => (a.aufwand && a.aufwand !== 'ultra' ? a.aufwand : undefined);

/** Im Browser fragt jede zusätzliche Kopfzeile erst um Erlaubnis. Nicht jeder Dienst kennt die Zusätze der Bibliothek, also weg damit. */
const OHNE_ZUSATZ = Object.fromEntries(['Arch', 'Lang', 'OS', 'Package-Version', 'Retry-Count', 'Runtime', 'Runtime-Version', 'Timeout', 'Async', 'Helper-Method'].map((x) => [`X-Stainless-${x}`, null]));

const kunde = (z: Zugang) =>
  new OpenAI({
    ...(z.imBrowser ? { dangerouslyAllowBrowser: true, defaultHeaders: OHNE_ZUSATZ } : {}),
    apiKey: z.schluessel || 'nicht-noetig', ...(z.adresse ? { baseURL: z.adresse } : {}), organization: null, project: null,
    // Erreichte Abo-Limits sofort melden statt weiter anzufragen
    ...(z.abo ? { maxRetries: 0 } : {}),
  });

function uebersetzen(f: unknown, name: string, z: Zugang): never {
  if (f instanceof OpenAI.APIUserAbortError) throw f;
  if (f instanceof OpenAI.APIConnectionError)
    throw new KiFehler(z.anbieter === 'ollama' ? `Ollama antwortet nicht unter ${z.adresse}. Läuft das Programm?` : `Keine Verbindung zu ${name}. Bitte Internetverbindung und Adresse prüfen.`);
  if (f instanceof OpenAI.APIError && z.abo) throw aboFehler(f.status, f.code ?? undefined, `${f.param ?? ''} ${f.message}`);
  if (f instanceof OpenAI.APIError) throw nachStatus(f.status, name, `${f.message}${f.param && !f.message.includes(f.param) ? ` (${f.param})` : ''}`);
  throw f;
}

/** ChatGPT über die Responses-Schnittstelle, mit API-Schlüssel oder Abo. */
export async function openaiSenden(a: KiAnfrage, z: Zugang, beiText: (t: string) => void, signal: AbortSignal): Promise<KiErgebnis> {
  try {
    const strom = await kunde(z).responses.create(
      {
        model: a.modell,
        instructions: a.system,
        store: false,
        stream: true,
        ...(stufe(a) ? { reasoning: { effort: stufe(a)! } } : {}),
        input: a.nachrichten.map((n) => ({ role: n.rolle === 'nutzer' ? ('user' as const) : ('assistant' as const), content: n.text })),
      },
      { signal },
    );
    let text = '';
    let ablehnung = '';
    let ergebnis: KiErgebnis | null = null;
    for await (const e of strom) {
      if (e.type === 'response.output_text.delta') {
        text += e.delta;
        beiText(e.delta);
      } else if (e.type === 'response.refusal.delta') ablehnung += e.delta;
      else if (e.type === 'response.completed' || e.type === 'response.incomplete') {
        const u = e.response.usage;
        ergebnis = {
          text,
          ende: ablehnung ? 'abgelehnt' : e.type === 'response.incomplete' ? (e.response.incomplete_details?.reason === 'content_filter' ? 'abgelehnt' : 'laenge') : 'fertig',
          modell: e.response.model,
          nutzung: { ein: u?.input_tokens ?? 0, aus: u?.output_tokens ?? 0 },
        };
      } else if (z.abo && (e.type === 'response.failed' || e.type === 'error')) throw aboFehler(undefined, (e.type === 'error' ? e.code : e.response.error?.code) ?? undefined);
      else if (e.type === 'response.failed') throw new KiFehler(`ChatGPT meldet: ${e.response.error?.message ?? 'unbekannter Fehler'}`);
      else if (e.type === 'error') throw new KiFehler(`ChatGPT meldet: ${e.message}`);
    }
    if (!ergebnis) throw new KiFehler('Die Verbindung zu ChatGPT ist abgebrochen. Bitte noch einmal versuchen.');
    return ergebnis;
  } catch (f) {
    return uebersetzen(f, 'ChatGPT', z);
  }
}

/** Beim Nachdenken schickt Mistral statt Text eine Liste aus Gedanken und Text: https://docs.mistral.ai/capabilities/reasoning */
const nurText = (inhalt: unknown): string =>
  typeof inhalt === 'string' ? inhalt : Array.isArray(inhalt) ? inhalt.map((x: { type?: unknown; text?: unknown } | null) => (x?.type === 'text' && typeof x.text === 'string' ? x.text : '')).join('') : '';

/** Mistral, Ollama und alle Dienste mit OpenAI-kompatibler Chat-Schnittstelle. */
export async function kompatibelSenden(a: KiAnfrage, z: Zugang, beiText: (t: string) => void, signal: AbortSignal): Promise<KiErgebnis> {
  const name = anbieterInfo(a.anbieter).name;
  try {
    const strom = await kunde(z).chat.completions.create(
      {
        model: a.modell,
        stream: true,
        ...(stufe(a) ? { reasoning_effort: stufe(a)! } : {}),
        ...(a.anbieter === 'mistral' ? {} : { stream_options: { include_usage: true } }),
        messages: [
          { role: 'system', content: a.system },
          ...a.nachrichten.map((n) => ({ role: n.rolle === 'ki' ? ('assistant' as const) : ('user' as const), content: n.text })),
        ],
      },
      { signal },
    );
    let text = '';
    let grund: string | null = null;
    let nutzung = { ein: 0, aus: 0 };
    let modell = a.modell;
    for await (const s of strom) {
      const t = nurText(s.choices[0]?.delta?.content);
      if (t) {
        text += t;
        beiText(t);
      }
      grund = s.choices[0]?.finish_reason ?? grund;
      if (s.usage) nutzung = { ein: s.usage.prompt_tokens, aus: s.usage.completion_tokens };
      if (s.model) modell = s.model;
    }
    if (!grund) throw new KiFehler(`Die Verbindung zu ${name} ist abgebrochen. Bitte noch einmal versuchen.`);
    return { text, ende: grund === 'length' ? 'laenge' : grund === 'content_filter' ? 'abgelehnt' : 'fertig', modell, nutzung };
  } catch (f) {
    return uebersetzen(f, name, z);
  }
}

/** Welche Stufen ein lokales Modell kennt, sagt nur Ollama selbst. Alte Fassungen schweigen dazu. */
async function ollamaModell(z: Zugang, id: string): Promise<KiModell> {
  try {
    const r = await fetch(`${z.adresse.replace(/\/v1$/, '')}/api/show`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: id }), signal: AbortSignal.timeout(5000) });
    return { id, ...(r.ok ? ollamaStufen(await r.json()) : {}) };
  } catch {
    return { id };
  }
}

export async function openaiModelle(z: Zugang): Promise<KiModell[]> {
  try {
    const l: string[] = [];
    for await (const m of kunde(z).models.list()) l.push(m.id);
    // Bei OpenAI enthält die Liste auch Bild-, Sprach- und Vektor-Modelle.
    if (z.anbieter === 'openai') return l.filter((m) => /^(gpt|o\d)/.test(m) && !/image|audio|realtime|transcribe|tts|search|instruct/.test(m)).sort().reverse().map((id) => ({ id }));
    l.sort();
    return z.anbieter === 'ollama' ? Promise.all(l.map((id) => ollamaModell(z, id))) : l.map((id) => ({ id }));
  } catch (f) {
    return uebersetzen(f, anbieterInfo(z.anbieter).name, z);
  }
}
