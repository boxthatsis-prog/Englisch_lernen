import type { Programm } from '../bruecke.ts';

/*
 * Live-Gespräch wie im Chat: Claude Code und Codex telefonieren selbst, mit ihrer eigenen Stimme. Die Englisch-Werkstatt tippt nur den Befehl ein und
 * liest am Bildschirmtext ab, ob der Anruf steht. Die Meldungen stammen aus Claude Code 2.1.358 und Codex 0.180.0 (codex-rs/tui/src/chatwidget/realtime.rs).
 */

export const ANRUF: Record<Programm, { an: string; aus: string }> = {
  claude: { an: '/voice call', aus: '/voice hangup' },
  codex: { an: '/voice', aus: '/voice stop' },
};

type Lage = 'an' | 'aus' | 'fehler';
const ABO = 'Für den Live-Anruf muss Claude Code mit deinem Claude-Abo angemeldet sein. Tippe im Fenster /login und ruf dann noch einmal an.';
const NICHT_FREI = 'Claude Code bietet den Live-Anruf für dieses Konto oder diesen Computer noch nicht an. In der Claude-App kannst du trotzdem live mit Claude sprechen.';
const GESPERRT = 'Der Live-Anruf ist in den Einstellungen von Claude Code abgeschaltet.';
const TON = 'Claude Code kommt nicht an Mikrofon oder Lautsprecher. Prüfe in den Einstellungen deines Computers unter „Datenschutz“, „Mikrofon“, ob Desktop-Apps es benutzen dürfen.';
const NETZ = 'Die Verbindung für den Anruf klappt nicht. Prüfe dein Internet und ruf noch einmal an.';
const VERSION = 'Deine Fassung ist zu alt für den Live-Anruf. Aktualisiere das Programm und ruf noch einmal an.';

/** Genaueres steht vor Allgemeinem. */
const MELDUNGEN: Record<Programm, [Lage, string, string?][]> = {
  claude: [
    ['an', 'Started a call with Claude.'], ['an', 'Already on a call.'],
    ['aus', 'Ended the call.'], ['aus', 'Not on a call.'],
    ['fehler', '/voice needs a Claude subscription', ABO], ['fehler', 'Voice calls need a Claude.ai account', ABO], ['fehler', 'Voice mode needs a Claude.ai', ABO],
    ['fehler', 'connect the call with your login', ABO], ['fehler', 'Your login has expired', ABO], ['fehler', "This computer couldn't be verified", ABO],
    ['fehler', 'Voice calls are off because', GESPERRT], ['fehler', 'Voice mode is turned off by', GESPERRT], ['fehler', "Voice calls aren't available", NICHT_FREI], ['fehler', "Voice mode isn't available", NICHT_FREI],
    ['fehler', "Claude Code can't use a microphone", TON], ['fehler', "Couldn't open the microphone or speaker", TON], ['fehler', 'The microphone or speaker is gone', TON], ['fehler', 'Microphone access is denied', TON],
    ['fehler', "Couldn't start the call", NETZ], ['fehler', "Couldn't reach the voice service", NETZ], ['fehler', "This network blocks the call's audio", NETZ], ['fehler', 'The audio connection was lost', NETZ], ['fehler', 'The call was lost', NETZ],
    ['fehler', 'Update Claude Code to make voice calls', VERSION], ['fehler', 'Unknown command: /voice', VERSION], ['fehler', 'Turned on voice mode', VERSION],
    ['fehler', 'the conversation got too long', 'Das Gespräch wurde zu lang und ist zu Ende. Ruf einfach noch einmal an.'],
    ['fehler', 'Call ended', 'Der Anruf ist zu Ende. Warum, steht im Fenster.'],
  ],
  codex: [
    ['an', 'Voice conversation started.'], ['aus', 'Voice conversation ended'],
    ['fehler', 'Sign in with ChatGPT to use voice', 'Für das Live-Gespräch muss Codex mit deinem ChatGPT-Konto angemeldet sein („Sign in with ChatGPT“), nicht mit einem API-Schlüssel.'],
    ['fehler', "Unrecognized command '/voice", VERSION], ['fehler', 'Voice requires macOS', 'Diese Fassung von Codex kann auf diesem Computer nicht live sprechen.'],
    ['fehler', 'Voice conversation failed', 'Das Live-Gespräch hat nicht geklappt. Den Grund nennt Codex im Fenster.'], ['fehler', 'Failed to start voice mode', 'Das Live-Gespräch startet nicht. Den Grund nennt Codex im Fenster.'], ['fehler', 'Failed to connect voice mode', 'Die Verbindung für das Live-Gespräch klappt nicht. Den Grund nennt Codex im Fenster.'],
    ['fehler', 'Voice stopped because', 'Codex hat das Live-Gespräch beendet. Den Grund nennt es im Fenster.'], ['fehler', 'Voice mode is unavailable', 'Codex kann hier gerade nicht live sprechen. Geh im Fenster zurück in das Hauptgespräch.'],
  ],
};

/** Umbrüche, Rahmen und die Art der Anführungszeichen hängen von der Breite und vom Terminal ab. */
export const schirmKern = (t: string): string => t.replace(/[\s\u2500-\u257f]+/g, '').replaceAll('’', "'");

export interface AnrufStand {
  /** Zählt alle Meldungen zum Anruf. Kommt eine dazu, hat sich etwas getan. */
  zahl: number;
  /** Was die letzte Meldung besagt */
  lage: Lage | null;
  text: string;
}

/** Sucht im Bildschirmtext nach der letzten Meldung zum Anruf. */
export function anrufLesen(id: Programm, schirm: string): AnrufStand {
  const kern = schirmKern(schirm);
  const stand: AnrufStand = { zahl: 0, lage: null, text: '' };
  let letzte = -1;
  for (const [lage, meldung, text = ''] of MELDUNGEN[id]) {
    const m = schirmKern(meldung);
    const wo = kern.lastIndexOf(m);
    if (wo < 0) continue;
    stand.zahl += kern.split(m).length - 1;
    if (wo > letzte) [letzte, stand.lage, stand.text] = [wo, lage, text];
  }
  return stand;
}
