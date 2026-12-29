import type { AboStand, AnbieterId, Aufwand, KiAnfrage, KiErgebnis, KiModell } from './ki/typen.ts';
import type { Mitgenommen } from './kern/lehrer.ts';

/* Was das PC-Programm der Oberfläche anbietet. Am Handy gibt es diese Brücke nicht. */

export type Programm = 'claude' | 'codex';
export interface PcInfo {
  version: string;
  plattform: string;
  programme: Record<Programm, boolean>;
}
export interface SpracheStand {
  da: boolean;
  groesse: number;
  stimmeDa: boolean;
  stimmeGroesse: number;
  reicht: boolean;
}
export type Vorlesestimme = 'vera' | 'charles';
export interface Sicherung {
  name: string;
  zeit: number;
  groesse: number;
}

export interface PcAufrufe {
  info(): PcInfo;
  oeffnen(adresse: string): void;
  kiSenden(id: string, anfrage: KiAnfrage, adresse: string, abo: boolean): KiErgebnis;
  kiAbbrechen(id: string): void;
  kiModelle(anbieter: AnbieterId, adresse: string, abo: boolean): KiModell[];
  codexModelle(): KiModell[];
  schluesselStand(): { da: AnbieterId[]; sicher: boolean };
  schluesselSetzen(anbieter: AnbieterId, wert: string): void;
  aboStand(): AboStand;
  aboAnmelden(anderes: boolean): AboStand;
  aboAbbrechen(): void;
  aboAbmelden(): boolean;
  terminalStarten(sitzung: string, programm: Programm, spalten: number, zeilen: number, modell: string, aufwand: Aufwand | undefined, unterlagen: { lernstand: string; lektion: string }): void;
  terminalEingabe(sitzung: string, text: string): void;
  terminalGroesse(sitzung: string, spalten: number, zeilen: number): void;
  terminalBeenden(sitzung: string): void;
  lernordnerZeigen(): void;
  spracheStand(): SpracheStand;
  spracheLaden(was: 'hoeren' | 'stimme'): void;
  spracheAbbrechen(): void;
  spracheLoeschen(): void;
  spracheVorbereiten(mitStimme: boolean): void;
  spracheErkennen(ton: Float32Array): string;
  spracheSprechen(text: string, n: number, stimme: Vorlesestimme): Float32Array | null;
  spracheVerwerfen(text: string, stimme: Vorlesestimme): void;
  sichern(stand: string): void;
  sicherungen(): Sicherung[];
  sicherungLesen(name: string): string;
  sicherungenZeigen(): void;
  abgleichStarten(stand: string): { adressen: string[]; code: string };
  abgleichBeenden(): void;
  wolkeStand(): { repo: string | null };
  /** Prüft den Zugang mit einem ersten Abgleich und merkt ihn sich dann. */
  wolkeEinrichten(repo: string, schluessel: string, passwort: string, stand: string): { repo: string; stand: string };
  wolkeAbgleichen(stand: string): string;
  wolkeTrennen(): void;
  /** Antwort auf das Ereignis „schluss“: Das Fenster darf jetzt zu. */
  schliessen(): void;
}
export interface PcEreignisse {
  kiText: { id: string; text: string };
  terminalDaten: { sitzung: string; daten: string };
  terminalEnde: { sitzung: string; code: number };
  mitgenommen: Mitgenommen[];
  fortschritt: { text: string; anteil: number };
  /** Zusammengeführter Stand nach einem Abgleich, oder null, wenn die Zeit um ist */
  abgleich: { stand: string | null };
  /** Der Nutzer schließt das Programm. Vorher soll noch abgeglichen werden. */
  schluss: null;
}

/** So liegt die Brücke im Fenster. Fehler kommen als Text, weil Electron sie sonst mit eigenem Vorspann versieht. */
export interface PcBruecke {
  rufen(name: keyof PcAufrufe, argumente: unknown[]): Promise<{ wert: unknown } | { fehler: string }>;
  bei(name: keyof PcEreignisse, fn: (d: never) => void): () => void;
}
export const AUFRUFE = [
  'info', 'oeffnen', 'kiSenden', 'kiAbbrechen', 'kiModelle', 'codexModelle', 'schluesselStand', 'schluesselSetzen', 'aboStand', 'aboAnmelden', 'aboAbbrechen', 'aboAbmelden',
  'terminalStarten', 'terminalEingabe', 'terminalGroesse', 'terminalBeenden', 'lernordnerZeigen', 'spracheStand', 'spracheLaden', 'spracheAbbrechen', 'spracheLoeschen', 'spracheVorbereiten',
  'spracheErkennen', 'spracheSprechen', 'spracheVerwerfen', 'sichern', 'sicherungen', 'sicherungLesen', 'sicherungenZeigen', 'abgleichStarten', 'abgleichBeenden',
  'wolkeStand', 'wolkeEinrichten', 'wolkeAbgleichen', 'wolkeTrennen', 'schliessen',
] as const satisfies readonly (keyof PcAufrufe)[];
export const EREIGNISSE = ['kiText', 'terminalDaten', 'terminalEnde', 'mitgenommen', 'fortschritt', 'abgleich', 'schluss'] as const satisfies readonly (keyof PcEreignisse)[];
