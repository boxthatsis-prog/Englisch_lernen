import { AUFWAND_NAMEN } from './aufwand.ts';
import type { KiAnfrage, KiErgebnis, KiModell, Zugang } from './typen.ts';
import { claudeModelle, claudeSenden } from './claude.ts';
import { KiFehler } from './fehler.ts';
import { geminiModelle, geminiSenden } from './gemini.ts';
import { kompatibelSenden, openaiModelle, openaiSenden } from './openai.ts';

export async function senden(a: KiAnfrage, z: Zugang, beiText: (t: string) => void, signal: AbortSignal): Promise<KiErgebnis> {
  let bisher = '';
  const merken = (t: string) => {
    bisher += t;
    beiText(t);
  };
  const funktion: (a: KiAnfrage, z: Zugang, t: (t: string) => void, s: AbortSignal) => Promise<KiErgebnis> = { anthropic: claudeSenden, openai: openaiSenden, google: geminiSenden, mistral: kompatibelSenden, ollama: kompatibelSenden, kompatibel: kompatibelSenden }[a.anbieter];
  try {
    return { ...(await funktion(a, z, merken, signal)), ...(a.aufwand ? { aufwand: a.aufwand } : {}) };
  } catch (f) {
    // Passt nur die Stufe nicht zum Modell, soll der Auftrag daran nicht scheitern.
    if (!signal.aborted && a.aufwand && !bisher && f instanceof KiFehler && f.stufe) {
      const { aufwand, ...ohne } = a;
      const r = await senden(ohne, z, beiText, signal);
      return { ...r, hinweis: [`${a.modell} nimmt den Denkaufwand „${AUFWAND_NAMEN[aufwand!]}“ nicht an. Die Antwort kam mit der Vorgabe des Modells.`, r.hinweis].filter(Boolean).join(' ') };
    }
    if (signal.aborted) return { text: bisher, ende: 'abgebrochen', modell: a.modell, nutzung: { ein: 0, aus: 0 } };
    throw f;
  }
}

export const modelle = (z: Zugang): Promise<KiModell[]> =>
  z.anbieter === 'anthropic' ? claudeModelle(z) : z.anbieter === 'google' ? geminiModelle(z) : openaiModelle(z);
