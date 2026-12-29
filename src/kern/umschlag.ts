/*
 * Verschlossener Umschlag für den Abgleich zwischen PC und Handy: Wer den Code nicht kennt, kann im WLAN weder mitlesen noch etwas unterschieben.
 * PBKDF2 und AES-GCM aus der Web-Kryptografie, die in Browser, Electron und Node gleich vorhanden ist.
 */
const ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Zehn Zeichen ohne Verwechslungsgefahr wie O und 0, das sind 50 Bit Zufall */
export const neuerCode = (): string => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => ZEICHEN[b & 31]).join('');
export const codeLesen = (t: string): string => t.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const codeZeigen = (c: string): string => `${c.slice(0, 5)}-${c.slice(5)}`;

async function schluessel(geheim: string, salz: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const roh = await crypto.subtle.importKey('raw', new TextEncoder().encode(geheim), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salz, iterations: 250_000 }, roh, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export const zuText = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i += 32_768) s += String.fromCharCode(...b.subarray(i, i + 32_768));
  return btoa(s);
};
export const ausText = (t: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(t), (x) => x.charCodeAt(0));

/** Aufbau: 16 Byte Salz, 12 Byte Einmalwert, Inhalt. Der Zweck steckt in der Prüfsumme und muss beim Öffnen derselbe sein. */
export async function versiegeln(b: Uint8Array<ArrayBuffer>, geheim: string, zweck: string): Promise<Uint8Array<ArrayBuffer>> {
  const [salz, einmal] = [crypto.getRandomValues(new Uint8Array(16)), crypto.getRandomValues(new Uint8Array(12))];
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: einmal, additionalData: new TextEncoder().encode(zweck) }, await schluessel(geheim, salz), b));
  const alles = new Uint8Array(28 + c.length);
  alles.set(salz);
  alles.set(einmal, 16);
  alles.set(c, 28);
  return alles;
}
export const entsiegeln = async (b: Uint8Array<ArrayBuffer>, geheim: string, zweck: string): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(16, 28), additionalData: new TextEncoder().encode(zweck) }, await schluessel(geheim, b.slice(0, 16)), b.slice(28)));

/** `richtung` steckt in der Prüfsumme: Eine Anfrage lässt sich nicht als Antwort zurückschicken. */
export const verschliessen = async (text: string, code: string, richtung: 'hin' | 'zurueck'): Promise<string> => zuText(await versiegeln(new TextEncoder().encode(text), codeLesen(code), richtung));
export async function aufschliessen(umschlag: string, code: string, richtung: 'hin' | 'zurueck'): Promise<string> {
  try {
    return new TextDecoder().decode(await entsiegeln(ausText(umschlag), codeLesen(code), richtung));
  } catch {
    throw new Error('Der Code stimmt nicht.');
  }
}
