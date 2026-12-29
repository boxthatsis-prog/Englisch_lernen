import type { AnbieterId, KiEinstellungen, KiStelle } from './typen.ts';

export interface AnbieterInfo {
  id: AnbieterId;
  name: string;
  firma: string;
  ort: string;
  braucht: 'schluessel' | 'adresse' | 'beides';
  schluesselSeite: string;
  schluesselHinweis: string;
  standardModell: string;
  vorschlaege: { id: string; name: string; hinweis: string }[];
  adresse?: string;
  datenschutz: string;
  besonderheit?: string;
  /** Was ein vorhandenes Abo bei diesem Anbieter bringt */
  abo?: { text: string; mehr: string };
}

/** Modellnamen laut Anbieter-Dokumentation, Stand 27.12.2026. Die App lädt mit eigenem Schlüssel stets die aktuelle Liste. */
export const ANBIETER: AnbieterInfo[] = [
  {
    id: 'anthropic', name: 'Claude', firma: 'Anthropic', ort: 'USA', braucht: 'schluessel',
    schluesselSeite: 'https://platform.claude.com/settings/keys', schluesselHinweis: 'sk-ant-…',
    standardModell: 'claude-opus-5-6',
    vorschlaege: [
      { id: 'claude-opus-5-6', name: 'Claude Opus 5.6', hinweis: 'Empfohlen als Lehrer' },
      { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', hinweis: 'Günstiger, gut für Gespräche' },
      { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', hinweis: 'Am günstigsten und schnell' },
      { id: 'claude-fable-5-2', name: 'Claude Fable 5.2', hinweis: 'Stärkstes Modell, teurer' },
    ],
    datenschutz: 'https://www.anthropic.com/legal/privacy',
    besonderheit: 'Claude Opus 5.6 setzt voraus, dass Anthropic Anfragen 30 Tage lang speichert. Lehnt ein Modell eine Anfrage ab, beantwortet sie automatisch ein anderes Claude-Modell.',
    abo: { text: 'Max, Ultra und Team enthalten ein monatliches Guthaben für diesen API-Zugang (Stand 26.12.2026). Schalte es bei claude.ai unter „Settings“ → „Billing“ frei, dann laufen Rollenspiel und Korrektur hier darüber. Mit Pro oder ohne Guthaben lernst du am PC über Claude Code: unter „Lehrer“ den Reiter „Claude Code“ wählen.', mehr: 'https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers' },
  },
  {
    id: 'openai', name: 'ChatGPT', firma: 'OpenAI', ort: 'USA', braucht: 'schluessel',
    schluesselSeite: 'https://platform.openai.com/api-keys', schluesselHinweis: 'sk-…',
    standardModell: 'gpt-6.3-astra',
    vorschlaege: [
      { id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra', hinweis: 'Stärkstes Modell' },
      { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', hinweis: 'Ausgewogen' },
      { id: 'gpt-6.1-terra', name: 'GPT-6.1 Terra', hinweis: 'Schnell, gut für Gespräche' },
      { id: 'gpt-6-luna', name: 'GPT-6 Luna', hinweis: 'Am günstigsten' },
    ],
    datenschutz: 'https://openai.com/policies/privacy-policy/',
    besonderheit: 'Die App schickt jede Anfrage mit „store: false“, damit OpenAI die Antwort nicht für spätere Abrufe ablegt.',
  },
  {
    id: 'google', name: 'Gemini', firma: 'Google', ort: 'USA / weltweit', braucht: 'schluessel',
    schluesselSeite: 'https://aistudio.google.com/apikey', schluesselHinweis: 'AIza…',
    standardModell: 'gemini-4-hydrogen',
    vorschlaege: [{ id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', hinweis: 'Standard in Googles eigener Bibliothek' }],
    datenschutz: 'https://policies.google.com/privacy',
    abo: { text: 'Google untersagt fremden Programmen, die Anmeldung aus Gemini CLI mitzubenutzen. Deshalb geht hier nur ein API-Schlüssel.', mehr: 'https://github.com/google-gemini/gemini-cli/blob/main/docs/resources/faq.md' },
  },
  {
    id: 'mistral', name: 'Mistral', firma: 'Mistral AI', ort: 'Frankreich', braucht: 'schluessel',
    schluesselSeite: 'https://console.mistral.ai/api-keys', schluesselHinweis: '',
    standardModell: 'mistral-large-4-0', adresse: 'https://api.mistral.ai/v1',
    vorschlaege: [
      { id: 'mistral-large-4-0', name: 'Mistral Large 4', hinweis: 'Stärkstes Modell' },
      { id: 'mistral-small-latest', name: 'Mistral Small', hinweis: 'Günstiger' },
    ],
    datenschutz: 'https://mistral.ai/terms#privacy-policy',
    abo: { text: 'Pro, Max und Team enthalten ein monatliches API-Kontingent, das laut Mistral auch für andere Programme gilt (Stand 26.12.2026).', mehr: 'https://docs.mistral.ai/vibe/code/cli/api-keys-profiles' },
  },
  {
    id: 'ollama', name: 'Ollama', firma: 'auf diesem Computer', ort: 'lokal', braucht: 'adresse',
    schluesselSeite: 'https://ollama.com/download', schluesselHinweis: '',
    standardModell: '', adresse: 'http://localhost:11434/v1', vorschlaege: [],
    datenschutz: '',
    besonderheit: 'Läuft auf deinem Computer. Solange die Adresse auf diesen Computer zeigt und kein Cloud-Modell gewählt ist, verlassen die Daten ihn nicht.',
  },
  {
    id: 'kompatibel', name: 'Anderer Anbieter', firma: 'selbst gewählt', ort: 'je nach Adresse', braucht: 'beides',
    schluesselSeite: '', schluesselHinweis: '',
    standardModell: '', adresse: '', vorschlaege: [], datenschutz: '',
    besonderheit: 'Für alle Dienste mit OpenAI-kompatibler Schnittstelle, zum Beispiel OpenRouter oder LM Studio.',
  },
];

/** Seite, auf der man bei ChatGPT Verbrauch und Limits je Programm sieht */
export const CHATGPT_NUTZUNG = 'https://chatgpt.com/settings/usage';
/** Läuft der gewählte Anbieter gerade über das ChatGPT-Abo? */
export const nutztAbo = (e: KiEinstellungen, id: AnbieterId = e.anbieter): boolean => id === 'openai' && e.chatgptAbo;
/** Abo und Schlüssel sind getrennte Stellen, weil OpenAI dort andere Modelle anbietet. */
export const stelleVon = (e: KiEinstellungen, id: AnbieterId = e.anbieter): KiStelle => (nutztAbo(e, id) ? 'chatgpt-abo' : id);
/** Das eingestellte Modell. Bei Claude Code und Codex leer, wenn die eigene Einstellung des Programms gelten soll. */
export const modellBei = (e: KiEinstellungen, s: KiStelle): string =>
  s === 'claude' || s === 'codex' ? (e.programmModelle[s] ?? '') : s === 'chatgpt-abo' ? e.chatgptAboModell : e.modelle[s] || anbieterInfo(s).standardModell;
export const modellVon = (e: KiEinstellungen, id: AnbieterId = e.anbieter): string => modellBei(e, stelleVon(e, id));
/** KiEinstellungen mit einem anderen Modell an dieser Stelle */
export const mitModell = (e: KiEinstellungen, s: KiStelle, modell: string): Partial<KiEinstellungen> =>
  s === 'claude' || s === 'codex' ? { programmModelle: { ...e.programmModelle, [s]: modell } } : s === 'chatgpt-abo' ? { chatgptAboModell: modell } : { modelle: { ...e.modelle, [s]: modell } };

export const anbieterInfo = (id: AnbieterId): AnbieterInfo => ANBIETER.find((a) => a.id === id) ?? ANBIETER[0]!;

/** Preise in US-Dollar je Million Token (Eingabe, Ausgabe). Quellen: Anthropic- und OpenAI-Preisliste, Stand Dezember 2026. */
const PREISE: Record<string, [number, number]> = {
  'claude-opus-5-6': [4, 20],
  'claude-sonnet-5-6': [2, 10],
  'claude-fable-5-2': [8, 40],
  'gpt-6.3-astra': [8, 40],
  'gpt-6.2-sol': [2, 10],
  'gpt-6.1-terra': [1, 5],
  'gpt-6-luna': [0.1, 0.5],
};

/** Rechenbeispiel für die Einstellungen. Die Mengen sind angenommen, nicht gemessen. */
export const KOSTEN_BEISPIEL = { ein: 20_000, aus: 30_000 };

/** Geschätzte Kosten in US-Dollar oder null, wenn kein geprüfter Preis bekannt ist. Rabatte durch Zwischenspeicher sind nicht eingerechnet. */
export function kostenSchaetzen(modell: string, ein: number, aus: number): number | null {
  // Haiku 5.5: ab 100.000 Token gilt ein höherer Tarif
  const p = modell === 'claude-haiku-5-5' ? (ein > 100_000 ? [0.5, 2.5] : [0.1, 0.5]) : PREISE[modell];
  return p ? (ein * p[0]! + aus * p[1]!) / 1e6 : null;
}
