import { safeStorage } from 'electron';
import { jsonLesen, jsonSchreiben, schlange } from './ablage.ts';

/**
 * Tresor für API-Schlüssel und Passwörter. Verschlüsselt über das Betriebssystem
 * (Windows: DPAPI, macOS: Schlüsselbund, Linux: Schlüsselbund-Dienst).
 * Werte gehen nie zurück an die Oberfläche.
 */
export class Tresor {
  private reihe = schlange();
  constructor(private readonly datei: string) {}

  async sicher(): Promise<boolean> {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) return false;
    return process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text';
  }

  private async alle(): Promise<Record<string, string>> {
    const o = await jsonLesen(this.datei).catch(() => ({}));
    return o && typeof o === 'object' ? (o as Record<string, string>) : {};
  }

  async vorhanden(): Promise<Set<string>> {
    return new Set(Object.keys(await this.alle()));
  }

  setzen(name: string, wert: string): Promise<void> {
    return this.reihe(async () => {
      const a = await this.alle();
      if (wert) {
        if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error('Dieser Computer stellt keinen verschlüsselten Speicher bereit. Der Schlüssel wurde nicht gespeichert.');
        a[name] = (await safeStorage.encryptStringAsync(wert)).toString('base64');
      } else delete a[name];
      await jsonSchreiben(this.datei, a, 0o600);
    });
  }

  async holen(name: string): Promise<string> {
    const roh = (await this.alle())[name];
    if (!roh) return '';
    try {
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(Buffer.from(roh, 'base64'));
      if (shouldReEncrypt) await this.setzen(name, result);
      return result;
    } catch {
      throw new Error('Der gespeicherte Schlüssel lässt sich nicht mehr entschlüsseln. Bitte neu eintragen.');
    }
  }
}
