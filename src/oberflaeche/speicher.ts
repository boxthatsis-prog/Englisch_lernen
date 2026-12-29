/* Kleine Ablage auf IndexedDB: ein Fach je Name. Sie fasst viel mehr als localStorage und hält auch Kryptoschlüssel. */
const oeffnen = (() => {
  let db: Promise<IDBDatabase> | null = null;
  return () =>
    (db ??= new Promise((ok, nein) => {
      const r = indexedDB.open('englisch-werkstatt', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('fach');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => {
        db = null;
        nein(new Error('Der Speicher dieses Browsers ist gesperrt. Im privaten Modus kann die App nichts behalten.'));
      };
    }));
})();

async function tun<T>(art: IDBTransactionMode, was: (f: IDBObjectStore, ok: (w: T) => void) => void): Promise<T> {
  const t = (await oeffnen()).transaction('fach', art);
  return new Promise((ok, nein) => {
    let wert: T;
    was(t.objectStore('fach'), (w) => (wert = w));
    t.oncomplete = () => ok(wert);
    t.onerror = t.onabort = () => nein(new Error(t.error?.name === 'QuotaExceededError' ? 'Der Speicher dieses Geräts ist voll. Dein letzter Lernschritt ist nicht gesichert.' : `Speichern ging nicht (${t.error?.name ?? 'unbekannt'}).`));
  });
}
export const holen = <T>(name: string): Promise<T | undefined> => tun('readonly', (f, ok) => void (f.get(name).onsuccess = (e) => ok((e.target as IDBRequest<T | undefined>).result)));
export const ablegen = (name: string, wert: unknown): Promise<void> => tun('readwrite', (f, ok) => (f.put(wert, name), ok(undefined)));
export const entfernen = (name: string): Promise<void> => tun('readwrite', (f, ok) => (f.delete(name), ok(undefined)));
/** Lesen und Schreiben in einem Zug, damit sich zwei offene Fenster nichts überschreiben */
export const aendern = <T>(name: string, wie: (alt: T | undefined) => T): Promise<T> =>
  tun('readwrite', (f, ok) => {
    f.get(name).onsuccess = (e) => {
      const neu = wie((e.target as IDBRequest<T | undefined>).result);
      f.put(neu, name);
      ok(neu);
    };
  });

/* ---------- API-Schlüssel am Handy ---------- */

/** Der Verschlüsselungsschlüssel lässt sich nicht auslesen, auch nicht von dieser App. Er bleibt in der Datenbank dieses Browsers. */
async function siegel(): Promise<CryptoKey> {
  const da = await holen<CryptoKey>('siegel');
  if (da) return da;
  const neu = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return aendern<CryptoKey>('siegel', (alt) => alt ?? neu);
}
type Verpackt = { iv: Uint8Array<ArrayBuffer>; daten: ArrayBuffer };
export async function geheimSetzen(name: string, wert: string): Promise<void> {
  if (!wert) return entfernen(`geheim:${name}`);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  await ablegen(`geheim:${name}`, { iv, daten: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await siegel(), new TextEncoder().encode(wert)) } satisfies Verpackt);
}
export async function geheimHolen(name: string): Promise<string> {
  const v = await holen<Verpackt>(`geheim:${name}`);
  if (!v) return '';
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: v.iv }, await siegel(), v.daten));
  } catch {
    throw new Error('Der gespeicherte Schlüssel lässt sich nicht mehr lesen. Bitte trag ihn neu ein.');
  }
}
export const geheimDa = async (name: string): Promise<boolean> => !!(await holen(`geheim:${name}`));
