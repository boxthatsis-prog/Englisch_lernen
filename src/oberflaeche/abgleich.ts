import { standSchema, tagVon, zusammenfuehren, type Stand } from '../kern/stand.ts';
import { aufschliessen, codeLesen, verschliessen } from '../kern/umschlag.ts';
import { ART } from './geraet.ts';
import { lesen, standAendern, standErsetzen } from './zustand.ts';

/* Lernstand als Datei sichern und einspielen, und vom Android-Handy aus direkt mit dem PC abgleichen. */

export const dateiName = (): string => `englisch-lernstand-${tagVon()}.json`;

export async function dateiSichern(): Promise<void> {
  const text = JSON.stringify(lesen().stand);
  if (ART === 'android') {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const { uri } = await Filesystem.writeFile({ path: dateiName(), data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    // Wer das Teilen-Fenster schließt, hat nichts falsch gemacht.
    await Share.share({ title: dateiName(), files: [uri] }).catch((f: Error) => {
      if (!/cancel/i.test(f.message)) throw f;
    });
    return;
  }
  const datei = new File([text], dateiName(), { type: 'application/json' });
  // Am iPhone landet ein Download schwer auffindbar, das Teilen-Menü bietet „In Dateien sichern“.
  if (ART === 'web' && navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [datei] })) {
    await navigator.share({ files: [datei] }).catch((f: Error) => {
      if (f.name !== 'AbortError') throw f;
    });
    return;
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(datei), download: datei.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

export function standLesen(text: string): Stand {
  let roh: unknown;
  try {
    roh = JSON.parse(text);
  } catch {
    throw new Error('Diese Datei ist keine Sicherung der Englisch-Werkstatt.');
  }
  const r = standSchema.safeParse(roh);
  if (!r.success) throw new Error('Diese Datei ist keine Sicherung der Englisch-Werkstatt oder stammt aus einer neueren Fassung.');
  return r.data as Stand;
}
/** Beide Stände zählen: Nichts geht verloren, egal welcher neuer ist. */
export const einspielen = (s: Stand): void => standAendern((alt) => zusammenfuehren(alt, s));
export const ersetzen = (s: Stand): void => standErsetzen(s);

/** Vom Handy zum PC: Der eigene Stand geht verschlüsselt hin, der gemeinsame kommt zurück. */
export async function mitPcAbgleichen(adresse: string, code: string): Promise<{ wolke?: unknown }> {
  const host = adresse.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '');
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) throw new Error('Tippe die Adresse so ein, wie sie am PC steht, zum Beispiel 192.168.178.20.');
  if (codeLesen(code).length !== 10) throw new Error('Der Code hat zehn Zeichen.');
  const { CapacitorHttp } = await import('@capacitor/core');
  const r = await CapacitorHttp.post({ url: `http://${host}:47110/abgleich`, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, data: await verschliessen(JSON.stringify(lesen().stand), code, 'hin'), responseType: 'text', connectTimeout: 8000, readTimeout: 30_000 }).catch(() => {
    throw new Error('Der PC ist nicht erreichbar. Sind beide Geräte im selben WLAN, und ist der Abgleich am PC noch offen? Vielleicht blockiert dort die Firewall. Ohne WLAN geht es mit „Automatischen Abgleich einrichten“.');
  });
  if (r.status !== 200) throw new Error(typeof r.data === 'string' && r.data ? r.data : `Der PC hat den Abgleich abgelehnt (${r.status}).`);
  const text = await aufschliessen(String(r.data), code, 'zurueck');
  einspielen(standLesen(text));
  return { wolke: (JSON.parse(text) as { wolke?: unknown }).wolke };
}
