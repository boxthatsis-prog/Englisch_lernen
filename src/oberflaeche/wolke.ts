import { useSyncExternalStore } from 'react';
import type { Stand } from '../kern/stand.ts';
import { KeinNetz, repoFinden, wolkeAbgleichen, zugangSchema, type WolkeZugang } from '../kern/wolke.ts';
import { einspielen, standLesen } from './abgleich.ts';
import { bei, pc } from './geraet.ts';
import { geheimHolen, geheimSetzen } from './speicher.ts';
import { lesen, melden } from './zustand.ts';

/*
 * Automatischer Abgleich über das private GitHub-Repo des Nutzers: beim Öffnen, beim Verlassen und beim Lernen alle fünf Minuten.
 * Am PC liegt der Zugang im Hauptprogramm, am Handy verschlüsselt in der App.
 */
const TAKT = 5 * 60_000;

export interface WolkeStand {
  /** null, solange nichts eingerichtet ist */
  repo: string | null;
  laeuft: boolean;
  zuletzt: number;
  problem: string;
}
let w: WolkeStand = { repo: null, laeuft: false, zuletzt: 0, problem: '' };
const hoerer = new Set<() => void>();
function setzen(neu: Partial<WolkeStand>): void {
  w = { ...w, ...neu };
  for (const h of hoerer) h();
}
export const useWolke = (): WolkeStand => useSyncExternalStore((h) => (hoerer.add(h), () => void hoerer.delete(h)), () => w);

const holen = (a: string, o?: RequestInit): Promise<Response> => fetch(a, o);
const zugangLesen = async (): Promise<WolkeZugang | null> => {
  const roh = await geheimHolen('wolke');
  return roh ? zugangSchema.parse(JSON.parse(roh)) : null;
};

/** Der Stand, der so schon im Repo liegt */
let abgelegt: Stand | null = null;
/** Zählt hoch, sobald getrennt oder neu eingerichtet wird. Ein Abgleich, der dann noch läuft, gilt nicht mehr. */
let ausgabe = 0;
let laufend: Promise<void> | null = null;

async function einmal(): Promise<void> {
  const [meine, vorher] = [ausgabe, lesen().stand];
  setzen({ laeuft: true });
  try {
    let neu: Stand;
    if (pc) neu = standLesen(await pc.wolkeAbgleichen(JSON.stringify(vorher)));
    else {
      const z = await zugangLesen();
      if (!z) return;
      neu = await wolkeAbgleichen(vorher, z, holen);
    }
    if (meine !== ausgabe) return;
    const inzwischen = lesen().stand !== vorher;
    einspielen(neu);
    abgelegt = inzwischen ? null : lesen().stand;
    setzen({ zuletzt: Date.now(), problem: '' });
  } finally {
    setzen({ laeuft: false });
  }
}
/** Gleicht jetzt ab. Läuft schon ein Abgleich, zählt der. */
export const jetztAbgleichen = (): Promise<void> => (laufend ??= einmal().finally(() => (laufend = null)));

/** Von selbst: Fehlendes Netz stört nicht, alles andere wird einmal gemeldet und steht dann in den Einstellungen. */
async function vonSelbst(): Promise<void> {
  if (!w.repo) return;
  try {
    await jetztAbgleichen();
  } catch (f) {
    const text = f instanceof Error ? f.message : String(f);
    if (!(f instanceof KeinNetz) && !/später nachgeholt/.test(text) && text !== w.problem) melden('fehler', `Automatischer Abgleich: ${text}`);
    setzen({ problem: text });
  }
}

export async function wolkeEinrichten(repo: string, schluessel: string, passwort: string): Promise<void> {
  if (passwort.length < 10) throw new Error('Das Passwort braucht mindestens zehn Zeichen.');
  const roh = schluessel.trim();
  if (!/^(github_pat_|ghp_)\w{20,}$/.test(roh)) throw new Error('Das ist kein Zugangsschlüssel von GitHub. Er beginnt mit „github_pat_“.');
  const vorher = lesen().stand;
  let name: string;
  let neu: Stand;
  // Gespeichert wird erst, wenn der erste Abgleich geklappt hat.
  if (pc) {
    const r = await pc.wolkeEinrichten(repo, roh, passwort, JSON.stringify(vorher));
    [name, neu] = [r.repo, standLesen(r.stand)];
  } else {
    name = await repoFinden(repo, roh, holen);
    const g = zugangSchema.safeParse({ repo: name, schluessel: roh, passwort });
    if (!g.success) throw new Error('Der Name des Repos passt nicht. Er sieht so aus: konto/name.');
    neu = await wolkeAbgleichen(vorher, g.data, holen);
    await geheimSetzen('wolke', JSON.stringify(g.data));
  }
  ausgabe++;
  einspielen(neu);
  setzen({ repo: name, zuletzt: Date.now(), problem: '' });
}
/** Der PC gibt den Zugang beim Abgleich im WLAN verschlüsselt ans Handy weiter. */
export async function wolkeUebernehmen(roh: unknown): Promise<boolean> {
  const g = zugangSchema.safeParse(roh);
  if (!g.success || pc) return false;
  await geheimSetzen('wolke', JSON.stringify(g.data));
  ausgabe++;
  setzen({ repo: g.data.repo, problem: '' });
  void vonSelbst();
  return true;
}
export async function wolkeTrennen(): Promise<void> {
  ausgabe++;
  setzen({ repo: null, zuletzt: 0, problem: '' });
  await (pc ? pc.wolkeTrennen() : geheimSetzen('wolke', ''));
}

/** Einmal nach dem Laden des Lernstands */
export async function wolkeStarten(): Promise<void> {
  const repo = pc ? (await pc.wolkeStand()).repo : ((await zugangLesen())?.repo ?? null);
  setzen({ repo });
  void vonSelbst();
  const offen = () => lesen().stand !== abgelegt;
  setInterval(() => !document.hidden && offen() && Date.now() - w.zuletzt >= TAKT && void vonSelbst(), 30_000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden ? offen() : Date.now() - w.zuletzt > 60_000) void vonSelbst();
  });
  addEventListener('online', () => void vonSelbst());
  // Das PC-Programm wartet beim Schließen kurz, bis der letzte Stand abgelegt ist.
  bei('schluss', () => void (offen() ? (laufend ?? Promise.resolve()).catch(() => undefined).then(vonSelbst) : Promise.resolve()).finally(() => void pc!.schliessen()));
}
