/** Fehler, dessen Text direkt in der Oberfläche erscheinen darf. */
export class KiFehler extends Error {
  /** Die gespeicherte Anmeldung ist verbraucht */
  neuAnmelden = false;
  /** Der Anbieter lehnt vermutlich nur den gewählten Denkaufwand ab */
  stufe = false;
}

const STUFE = /effort|reasoning|thinking/i;

export function nachStatus(status: number | undefined, anbieter: string, nachricht: string): KiFehler {
  if ((status === 400 || status === 422) && STUFE.test(nachricht)) return Object.assign(new KiFehler(`${anbieter} meldet: ${nachricht.slice(0, 300)}`), { stufe: true });
  if (status === 401) return new KiFehler(`${anbieter} hat den Schlüssel abgelehnt. Bitte in den Einstellungen prüfen.`);
  if (status === 402) return new KiFehler(`Das Guthaben bei ${anbieter} ist aufgebraucht oder die Abrechnung ist nicht eingerichtet.`);
  if (status === 403) return new KiFehler(`Der Schlüssel darf dieses Modell bei ${anbieter} nicht benutzen.`);
  if (status === 404) return new KiFehler(`Das gewählte Modell gibt es bei ${anbieter} nicht (mehr). Bitte in den Einstellungen die Modellliste neu laden.`);
  if (status === 413) return new KiFehler('Die Anfrage ist zu groß. Bitte weniger Text schicken.');
  if (status === 429) return new KiFehler(`${anbieter} meldet zu viele Anfragen oder ein erreichtes Limit. Bitte kurz warten oder das Guthaben prüfen.`);
  if (status && status >= 500) return new KiFehler(`${anbieter} ist gerade überlastet oder gestört (Status ${status}). Bitte später noch einmal versuchen.`);
  return new KiFehler(`${anbieter} meldet: ${nachricht.slice(0, 300)}`);
}

const VERBRAUCHT = ['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused'];

/** Fehlerkennungen laut https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery */
export function aboFehler(status: number | undefined, kennung = '', feld = ''): KiFehler {
  if (VERBRAUCHT.includes(kennung)) return Object.assign(new KiFehler('Deine Anmeldung bei ChatGPT ist abgelaufen. Bitte in den Einstellungen neu anmelden.'), { neuAnmelden: true });
  const sauber = /^[\w.-]{1,80}$/.test(kennung) ? kennung : '';
  switch (kennung) {
    case 'access_denied':
      return new KiFehler('Du hast die Anmeldung im Browser abgelehnt oder abgebrochen.');
    case 'subscription_sharing_usage_limit_exceeded':
      return new KiFehler('Das Limit deines ChatGPT-Abos oder das Limit für dieses Programm ist erreicht. Über „Nutzung verwalten“ siehst du, welches es ist.');
    case 'subscription_sharing_user_not_eligible':
      return new KiFehler('Dein ChatGPT-Konto darf das Abo hier nicht nutzen. OpenAI nennt Plus und Pro als Voraussetzung.');
    case 'subscription_sharing_unsupported_capability':
      return Object.assign(new KiFehler('ChatGPT unterstützt diese Anfrage oder dieses Modell nicht über das Abo. Bitte ein anderes Modell wählen.'), { stufe: STUFE.test(feld) });
  }
  if (status === 401 || kennung === 'subscription_sharing_invalid_user') return new KiFehler('ChatGPT hat die Anmeldung nicht angenommen. Bitte in den Einstellungen abmelden und neu anmelden.');
  if (status === 403) return new KiFehler(`OpenAI erlaubt die Abo-Nutzung für diese Anfrage nicht${sauber ? ` (${sauber})` : ''}. Das kann am Konto oder am Land liegen.`);
  if (status === 404) return new KiFehler('Das gewählte Modell gibt es in deinem Abo nicht. Bitte in den Einstellungen die Modellliste neu laden.');
  if (status === 413) return new KiFehler('Die Anfrage ist zu groß. Bitte weniger Text schicken.');
  if (status === 429) return new KiFehler('ChatGPT meldet zu viele Anfragen. Bitte kurz warten.');
  if (status && status >= 500) return new KiFehler(`ChatGPT ist gerade überlastet oder gestört (Status ${status}). Bitte später noch einmal versuchen.`);
  return Object.assign(new KiFehler(`ChatGPT meldet einen Fehler${sauber ? ` (${sauber})` : ''}. Bitte noch einmal versuchen.`), { stufe: status === 400 && STUFE.test(feld) });
}
