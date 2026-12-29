import { ApiError, GoogleGenAI, FinishReason, ThinkingLevel } from '@google/genai';
import type { Aufwand, KiAnfrage, KiErgebnis, KiModell, Zugang } from './typen.ts';
import { KiFehler, nachStatus } from './fehler.ts';

const STUFEN: Partial<Record<Aufwand, ThinkingLevel>> = { minimal: ThinkingLevel.MINIMAL, low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH, xhigh: ThinkingLevel.XHIGH };

const kunde = (z: Zugang) => new GoogleGenAI({ apiKey: z.schluessel, ...(z.adresse ? { httpOptions: { baseUrl: z.adresse } } : {}) });

function uebersetzen(f: unknown, signal?: AbortSignal): never {
  if (signal?.aborted || f instanceof KiFehler) throw f;
  if (f instanceof ApiError) {
    // Ungültige Schlüssel meldet Google mit Status 400
    if (f.status === 400 && /API key/i.test(f.message)) throw nachStatus(401, 'Gemini', f.message);
    throw nachStatus(f.status, 'Gemini', f.message);
  }
  if (f instanceof TypeError) throw new KiFehler('Keine Verbindung zu Gemini. Bitte Internetverbindung prüfen.');
  throw f;
}

export async function geminiSenden(a: KiAnfrage, z: Zugang, beiText: (t: string) => void, signal: AbortSignal): Promise<KiErgebnis> {
  const stufe = a.aufwand && STUFEN[a.aufwand];
  try {
    const strom = await kunde(z).models.generateContentStream({
      model: a.modell,
      contents: a.nachrichten.map((n) => ({
        role: n.rolle === 'nutzer' ? 'user' : 'model',
        parts: [{ text: n.text }],
      })),
      config: { systemInstruction: a.system, abortSignal: signal, ...(stufe ? { thinkingConfig: { thinkingLevel: stufe } } : {}) },
    });
    let text = '';
    let grund: FinishReason | undefined;
    let nutzung = { ein: 0, aus: 0 };
    let modell = a.modell;
    let gesperrt = false;
    for await (const s of strom) {
      const t = s.text;
      if (t) {
        text += t;
        beiText(t);
      }
      if (s.promptFeedback?.blockReason) gesperrt = true;
      grund = s.candidates?.[0]?.finishReason ?? grund;
      const u = s.usageMetadata;
      if (u) nutzung = { ein: u.promptTokenCount ?? 0, aus: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
      if (s.modelVersion) modell = s.modelVersion;
    }
    signal.throwIfAborted();
    if (!grund && !gesperrt) throw new KiFehler('Die Verbindung zu Gemini ist abgebrochen. Bitte noch einmal versuchen.');
    return { text, ende: gesperrt || (grund !== FinishReason.STOP && grund !== FinishReason.MAX_TOKENS) ? 'abgelehnt' : grund === FinishReason.MAX_TOKENS ? 'laenge' : 'fertig', modell, nutzung };
  } catch (f) {
    return uebersetzen(f, signal);
  }
}

export async function geminiModelle(z: Zugang): Promise<KiModell[]> {
  try {
    const l: KiModell[] = [];
    for await (const m of await kunde(z).models.list()) {
      const name = m.name?.replace(/^models\//, '');
      if (name?.startsWith('gemini') && (!m.supportedActions || m.supportedActions.includes('generateContent'))) l.push({ id: name, ...(m.displayName ? { name: m.displayName } : {}), ...(m.thinking === false ? { stufen: [] } : {}) });
    }
    return l;
  } catch (f) {
    return uebersetzen(f);
  }
}
