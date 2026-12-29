import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

/** Unter Windows halten OneDrive oder ein Virenscanner frisch geschriebene Dateien manchmal kurz fest. */
export async function umbenennen(von: string, nach: string, tun: typeof rename = rename): Promise<void> {
  for (let versuch = 0; ; versuch++) {
    try {
      return await tun(von, nach);
    } catch (f) {
      if (versuch >= 7 || !['EPERM', 'EACCES', 'EBUSY'].includes(String((f as NodeJS.ErrnoException).code))) throw f;
      await new Promise((r) => setTimeout(r, 20 * 2 ** versuch));
    }
  }
}

/** Schreibt erst in eine Nebendatei und benennt dann um: Ein Absturz hinterlässt nie eine halbe Datei. */
export async function sicherSchreiben(ziel: string, inhalt: string | Uint8Array, rechte?: number): Promise<void> {
  await mkdir(path.dirname(ziel), { recursive: true });
  const neben = `${ziel}.${randomBytes(4).toString('hex')}.neu`;
  try {
    await writeFile(neben, inhalt, rechte === undefined ? {} : { mode: rechte });
    await umbenennen(neben, ziel);
  } catch (f) {
    await rm(neben, { force: true });
    throw f;
  }
}

export async function jsonLesen(pfad: string): Promise<unknown> {
  let roh: string;
  try {
    roh = await readFile(pfad, 'utf8');
  } catch (f) {
    if ((f as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw f;
  }
  return JSON.parse(roh);
}

export const jsonSchreiben = (pfad: string, o: unknown, rechte?: number): Promise<void> => sicherSchreiben(pfad, JSON.stringify(o, null, 2) + '\n', rechte);

/** Führt Aufgaben nacheinander aus, damit sich Speichervorgänge nicht überholen. */
export function schlange(): <T>(aufgabe: () => Promise<T>) => Promise<T> {
  let letzte: Promise<unknown> = Promise.resolve();
  return (aufgabe) => {
    const jetzt = letzte.then(aufgabe, aufgabe);
    letzte = jetzt.catch(() => undefined);
    return jetzt;
  };
}
