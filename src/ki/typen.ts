export type AnbieterId = 'anthropic' | 'openai' | 'google' | 'mistral' | 'ollama' | 'kompatibel';
/** Wo eine Modellwahl gilt. Das ChatGPT-Abo und die beiden Programme bieten andere Modelle als der API-Schlüssel. */
export type KiStelle = AnbieterId | 'chatgpt-abo' | 'claude' | 'codex';
export type Aufwand = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra';

export interface KiModell {
  id: string;
  name?: string;
  stufen?: Aufwand[];
  vorgabe?: Aufwand;
}
export interface KiNachricht {
  rolle: 'nutzer' | 'ki';
  text: string;
}
export interface KiAnfrage {
  anbieter: AnbieterId;
  modell: string;
  aufwand?: Aufwand;
  system: string;
  nachrichten: KiNachricht[];
}
export interface KiErgebnis {
  text: string;
  ende: 'fertig' | 'laenge' | 'abgelehnt' | 'abgebrochen';
  modell: string;
  nutzung: { ein: number; aus: number };
  hinweis?: string;
}
export interface Zugang {
  anbieter: AnbieterId;
  schluessel: string;
  adresse: string;
  /** Läuft über das ChatGPT-Abo statt über einen API-Schlüssel */
  abo?: boolean;
  /** Läuft in der Oberfläche statt im Hauptprogramm. Am Handy geht es nicht anders. */
  imBrowser?: boolean;
}

export interface KiEinstellungen {
  anbieter: AnbieterId;
  modelle: Partial<Record<AnbieterId, string>>;
  adressen: Partial<Record<AnbieterId, string>>;
  aufwand: Partial<Record<KiStelle, Aufwand>>;
  chatgptAbo: boolean;
  chatgptAboModell: string;
  programmModelle: { claude?: string; codex?: string };
  /** Anbieter, denen der Nutzer das Senden erlaubt hat */
  erlaubt: AnbieterId[];
}
export const KI_VORGABEN: KiEinstellungen = { anbieter: 'anthropic', modelle: {}, adressen: {}, aufwand: {}, chatgptAbo: false, chatgptAboModell: '', programmModelle: {}, erlaubt: [] };

export interface AboStand {
  angemeldet: boolean;
  freigabe: boolean;
  konto: string;
  bekannt: boolean;
}
