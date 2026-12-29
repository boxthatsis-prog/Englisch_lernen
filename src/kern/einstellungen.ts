import { KI_VORGABEN, type KiEinstellungen } from '../ki/typen.ts';
import type { Vorlesestimme } from '../bruecke.ts';

/** Einstellungen dieses Geräts. Sie wandern beim Abgleich nicht mit, weil PC und Handy verschieden angebunden sind. */
export interface Einstellungen {
  ki: KiEinstellungen;
  aussehen: 'auto' | 'hell' | 'dunkel';
  /** Aufnahmen beim Zeigen neuer Wörter und Sätze von selbst abspielen */
  selbstAbspielen: boolean;
  /** Antworten der KI vorlesen */
  vorlesen: boolean;
  stimme: Vorlesestimme;
  /** Aussprache bewerten. Lädt am Handy einmal rund 63 MB. */
  bewerten: boolean;
  toene: boolean;
  /** Kennung für die Tageszählung, zufällig und ohne Bezug zum Gerät */
  geraet: string;
  verbrauch: { monat: string; modelle: Record<string, { ein: number; aus: number; anfragen: number }> };
}
export const VORGABEN: Einstellungen = { ki: KI_VORGABEN, aussehen: 'auto', selbstAbspielen: true, vorlesen: true, stimme: 'vera', bewerten: true, toene: true, geraet: '', verbrauch: { monat: '', modelle: {} } };
