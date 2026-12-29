import { ANBIETER, anbieterInfo, modellVon, nutztAbo, stelleVon } from '../ki/anbieter.ts';
import { stufenVon, wirksam } from '../ki/aufwand.ts';
import type { AnbieterId, KiEinstellungen, KiErgebnis, KiModell, KiNachricht, KiStelle } from '../ki/typen.ts';
import { bei, IPHONE, pc, ART } from './geraet.ts';
import { geheimDa, geheimHolen, geheimSetzen } from './speicher.ts';
import { einstellen, lesen } from './zustand.ts';
import { tagVon } from '../kern/stand.ts';

/* Anfragen an die KI. Am PC laufen sie über das Hauptprogramm, wo die Schlüssel liegen, am Handy direkt von hier zum gewählten Anbieter. */

/** Am Handy gibt es kein Ollama auf demselben Gerät. */
export const VERFUEGBAR = ANBIETER.filter((a) => pc || a.id !== 'ollama');

/** Die Bibliotheken der Anbieter kommen erst, wenn sie gebraucht werden. */
const direkt = () => import('../ki/index.ts');

const adresse = (e: KiEinstellungen, a: AnbieterId): string => e.adressen[a] ?? '';

export async function schluesselDa(): Promise<{ da: Set<AnbieterId>; sicher: boolean }> {
  if (pc) {
    const s = await pc.schluesselStand();
    return { da: new Set(s.da), sicher: s.sicher };
  }
  const l = await Promise.all(ANBIETER.map(async (a) => ((await geheimDa(a.id)) ? [a.id] : [])));
  return { da: new Set(l.flat()), sicher: true };
}
export const schluesselSetzen = (a: AnbieterId, wert: string): Promise<void> => (pc ? pc.schluesselSetzen(a, wert) : geheimSetzen(a, wert.trim()));

async function zugang(e: KiEinstellungen, a: AnbieterId) {
  const info = anbieterInfo(a);
  const schluessel = await geheimHolen(a);
  if (info.braucht === 'schluessel' && !schluessel) throw new Error(`Für ${info.name} ist noch kein Schlüssel hinterlegt.`);
  return { anbieter: a, schluessel: schluessel || 'ohne', adresse: info.braucht === 'schluessel' ? (info.adresse ?? '') : adresse(e, a) || info.adresse || '', imBrowser: true };
}

const listen = new Map<KiStelle, Promise<KiModell[]>>();
/** Aktuelle Modellliste. Ohne Schlüssel oder Netz bleibt es bei den Vorschlägen. */
export function modellListe(s: KiStelle, neu = false): Promise<KiModell[]> {
  if (neu) listen.delete(s);
  let l = listen.get(s);
  if (!l) {
    const e = lesen().einst.ki;
    l = (async () => {
      if (s === 'claude') return [];
      if (s === 'codex') return pc ? pc.codexModelle() : [];
      const a: AnbieterId = s === 'chatgpt-abo' ? 'openai' : s;
      if (pc) return pc.kiModelle(a, adresse(e, a), s === 'chatgpt-abo');
      return (await direkt()).modelle(await zugang(e, a));
    })();
    l.catch(() => listen.delete(s));
    listen.set(s, l);
  }
  return l;
}

/** Fehlt noch etwas, bevor die KI antworten kann? */
export async function kiBereit(): Promise<'bereit' | 'schluessel' | 'zustimmung'> {
  const e = lesen().einst.ki;
  const info = anbieterInfo(e.anbieter);
  if (nutztAbo(e)) {
    if (!(await pc!.aboStand()).freigabe) return 'schluessel';
  } else if (info.braucht === 'schluessel' ? !(await schluesselDa()).da.has(e.anbieter) : !(adresse(e, e.anbieter) || info.adresse) || !modellVon(e)) return 'schluessel';
  return e.erlaubt.includes(e.anbieter) ? 'bereit' : 'zustimmung';
}

function verbrauchen(modell: string, n: KiErgebnis['nutzung']): void {
  const monat = tagVon().slice(0, 7);
  const v = lesen().einst.verbrauch;
  const modelle = v.monat === monat ? v.modelle : {};
  const m = modelle[modell] ?? { ein: 0, aus: 0, anfragen: 0 };
  einstellen({ verbrauch: { monat, modelle: { ...modelle, [modell]: { ein: m.ein + n.ein, aus: m.aus + n.aus, anfragen: m.anfragen + 1 } } } });
}

/** Schickt eine Anfrage mit dem Modell und dem Denkaufwand, die der Nutzer gewählt hat. */
export async function fragen(system: string, nachrichten: KiNachricht[], o: { beiText?: (bisher: string) => void; signal?: AbortSignal } = {}): Promise<KiErgebnis> {
  const e = lesen().einst.ki;
  if (!e.erlaubt.includes(e.anbieter)) throw new Error('Du hast dem Senden an diesen Anbieter noch nicht zugestimmt.');
  const stelle = stelleVon(e);
  const modell = modellVon(e);
  if (!modell) throw new Error('Wähl zuerst ein Modell aus.');
  const aufwand = wirksam(e.aufwand[stelle], stufenVon(stelle, modell, await (listen.get(stelle) ?? Promise.resolve([])).catch(() => [])).stufen);
  const anfrage = { anbieter: e.anbieter, modell, ...(aufwand ? { aufwand } : {}), system, nachrichten };
  const signal = o.signal ?? new AbortController().signal;
  let bisher = '';
  const beiText = (t: string) => o.beiText?.((bisher += t));
  let r: KiErgebnis;
  if (pc) {
    const id = crypto.randomUUID();
    const weg = bei('kiText', (d) => d.id === id && beiText(d.text));
    const stopp = () => void pc!.kiAbbrechen(id);
    signal.addEventListener('abort', stopp);
    try {
      r = await pc.kiSenden(id, anfrage, adresse(e, e.anbieter), nutztAbo(e));
    } finally {
      weg();
      signal.removeEventListener('abort', stopp);
    }
  } else r = await (await direkt()).senden(anfrage, await zugang(e, e.anbieter), beiText, signal);
  if (!nutztAbo(e) && r.nutzung.ein + r.nutzung.aus > 0) verbrauchen(modell, r.nutzung);
  if (r.ende === 'abgelehnt') throw new Error('Die KI wollte auf diese Nachricht nicht antworten. Formulier sie bitte anders.');
  if (r.ende === 'laenge') throw new Error('Die Antwort wurde zu lang und ist abgeschnitten. Versuch es noch einmal.');
  if (r.ende === 'fertig' && !r.text.trim()) throw new Error('Die KI hat eine leere Antwort geschickt. Versuch es noch einmal.');
  return r;
}

/** Hinweis zum Schlüssel je Gerät */
export const SCHLUESSELORT = ART === 'pc' ? 'Der Schlüssel liegt verschlüsselt auf diesem Computer.' : IPHONE ? 'Der Schlüssel liegt verschlüsselt in Safari auf diesem Gerät. Löschst du die Websitedaten, ist er weg.' : 'Der Schlüssel liegt verschlüsselt auf diesem Gerät und geht nur an den Anbieter selbst.';
