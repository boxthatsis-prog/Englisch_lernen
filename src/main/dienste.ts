import { app, shell, type BrowserWindow } from 'electron';
import path from 'node:path';
import type { PcAufrufe, PcEreignisse } from '../bruecke.ts';
import { anbieterInfo } from '../ki/anbieter.ts';
import { modelle, senden } from '../ki/index.ts';
import type { AnbieterId, Zugang } from '../ki/typen.ts';
import { standSchema, type Stand } from '../kern/stand.ts';
import { repoFinden, wolkeAbgleichen, zugangSchema, type WolkeZugang } from '../kern/wolke.ts';
import { Abgleich } from './abgleich.ts';
import { ChatgptAbo } from './chatgpt-abo.ts';
import { Tresor } from './geheim.ts';
import { Lernordner, Sicherungen } from './lernordner.ts';
import { Sprache } from './sprache.ts';
import { codexModelle, ptyLaden, Terminals, terminalStand } from './terminal.ts';

export type Dienste = { [K in keyof PcAufrufe]: (...a: Parameters<PcAufrufe[K]>) => ReturnType<PcAufrufe[K]> | Promise<ReturnType<PcAufrufe[K]>> };

export function diensteEinrichten(fenster: () => BrowserWindow | null, laufzeit: string, zumachen: () => void): { dienste: Dienste; schliessen: () => Promise<void> | null } {
  const melden = <K extends keyof PcEreignisse>(name: K, d: PcEreignisse[K]) => {
    const f = fenster();
    if (f && !f.isDestroyed()) f.webContents.send(name, d);
  };
  const daten = app.getPath('userData');
  const dokumente = path.join(app.getPath('documents'), 'Englisch-Werkstatt');
  const tresor = new Tresor(path.join(daten, 'schluessel.json'));
  const abo = new ChatgptAbo(tresor, (a) => shell.openExternal(a));
  const lernordner = new Lernordner(path.join(dokumente, 'Unterricht'), path.join(daten, 'anleitung.json'), (l) => melden('mitgenommen', l));
  const sicherungen = new Sicherungen(path.join(dokumente, 'Sicherungen'));
  const sprache = new Sprache(path.join(daten, 'modelle'), laufzeit, (text, anteil) => melden('fortschritt', { text, anteil }));
  const terminals = new Terminals(
    () => ptyLaden(app.isPackaged ? path.join(process.resourcesPath, 'node-pty') : path.join(app.getAppPath(), 'node_modules/node-pty')),
    (sitzung, d) => melden('terminalDaten', { sitzung, daten: d }),
    (sitzung, code) => {
      void lernordner.nachsehen();
      melden('terminalEnde', { sitzung, code });
    },
  );
  const wolke = async (): Promise<WolkeZugang | null> => {
    const roh = await tresor.holen('wolke');
    return roh ? zugangSchema.parse(JSON.parse(roh)) : null;
  };
  // Nur für Tests aus dem Quellcode: ein nachgestelltes GitHub auf diesem Rechner
  const github = app.isPackaged ? undefined : process.env.ENGLISCH_GITHUB;
  const holen = (a: string, o?: RequestInit) => fetch(a, o);
  const standAus = (roh: string) => standSchema.parse(JSON.parse(roh)) as Stand;
  const abgleich = new Abgleich((stand) => melden('abgleich', { stand }), async () => {
    const z = await wolke().catch(() => null);
    return z ? { wolke: z } : {};
  });
  const laufend = new Map<string, AbortController>();

  /** Eigene Adressen gelten nur dort, wo der Anbieter eine verlangt. Sonst ginge ein Schlüssel an eine fremde Adresse. */
  const zugang = async (a: AnbieterId, adresse: string, ueberAbo: boolean): Promise<Zugang> => {
    if (a === 'openai' && ueberAbo) return { anbieter: a, schluessel: await abo.zugriff(), adresse: abo.api, abo: true };
    const info = anbieterInfo(a);
    const schluessel = await tresor.holen(`ki:${a}`);
    if (info.braucht === 'schluessel' && !schluessel) throw new Error(`Für ${info.name} ist noch kein Schlüssel hinterlegt.`);
    if (info.braucht !== 'schluessel' && adresse && !/^https?:\/\//.test(adresse)) throw new Error('Die Adresse muss mit http:// oder https:// beginnen.');
    return { anbieter: a, schluessel: schluessel || 'ohne', adresse: info.braucht === 'schluessel' ? (info.adresse ?? '') : adresse || info.adresse || '' };
  };

  const dienste: Dienste = {
    info: () => ({ version: app.getVersion(), plattform: process.platform, programme: terminalStand() }),
    oeffnen: (adresse) => {
      if (/^(https:|mailto:)/.test(adresse)) void shell.openExternal(adresse);
    },
    kiSenden: async (id, a, adresse, ueberAbo) => {
      const abbruch = new AbortController();
      laufend.set(id, abbruch);
      try {
        return await senden(a, await zugang(a.anbieter, adresse, ueberAbo), (text) => melden('kiText', { id, text }), abbruch.signal);
      } finally {
        laufend.delete(id);
      }
    },
    kiAbbrechen: (id) => laufend.get(id)?.abort(),
    kiModelle: async (a, adresse, ueberAbo) => (a === 'openai' && ueberAbo ? abo.modelle() : modelle(await zugang(a, adresse, false))),
    codexModelle: () => codexModelle(),
    schluesselStand: async () => ({ da: [...(await tresor.vorhanden())].flatMap((n) => (n.startsWith('ki:') ? [n.slice(3) as AnbieterId] : [])), sicher: await tresor.sicher() }),
    schluesselSetzen: (a, wert) => tresor.setzen(`ki:${anbieterInfo(a).id}`, wert.trim()),
    aboStand: () => abo.stand(),
    aboAnmelden: async (anderes) => {
      await abo.anmelden(anderes);
      fenster()?.show();
      fenster()?.focus();
      return abo.stand();
    },
    aboAbbrechen: () => abo.abbrechen(),
    aboAbmelden: () => abo.abmelden(),
    terminalStarten: async (sitzung, programm, spalten, zeilen, modell, aufwand, unterlagen) => {
      if (programm !== 'claude' && programm !== 'codex') throw new Error('Dieses Programm gibt es nicht.');
      await lernordner.vorbereiten(unterlagen);
      terminals.starten(sitzung, programm, lernordner.ordner, spalten, zeilen, modell, aufwand);
    },
    terminalEingabe: (s, t) => terminals.eingabe(s, t),
    terminalGroesse: (s, x, y) => terminals.groesse(s, x, y),
    terminalBeenden: (s) => terminals.beenden(s),
    lernordnerZeigen: async () => void (await shell.openPath(lernordner.ordner)),
    spracheStand: () => sprache.stand(),
    spracheLaden: (was) => sprache.laden(was),
    spracheAbbrechen: () => sprache.abbrechen(),
    spracheLoeschen: () => sprache.loeschen(),
    spracheVorbereiten: (mitStimme) => sprache.vorbereiten(mitStimme),
    spracheErkennen: (ton) => sprache.erkennen(ton),
    spracheSprechen: (text, n, stimme) => sprache.sprechen(text, n, stimme),
    spracheVerwerfen: (text, stimme) => sprache.verwerfen(text, stimme),
    sichern: (stand) => sicherungen.schreiben(stand),
    sicherungen: () => sicherungen.liste(),
    sicherungLesen: (name) => sicherungen.lesen(name),
    sicherungenZeigen: async () => void (await shell.openPath(sicherungen.ordner)),
    abgleichStarten: (stand) => abgleich.starten(stand),
    abgleichBeenden: () => abgleich.beenden(),
    wolkeStand: async () => ({ repo: (await tresor.vorhanden()).has('wolke') ? ((await wolke())?.repo ?? null) : null }),
    wolkeEinrichten: async (repo, schluessel, passwort, stand) => {
      const g = zugangSchema.safeParse({ repo: await repoFinden(repo, schluessel, holen, github), schluessel, passwort });
      if (!g.success) throw new Error('Der Name des Repos passt nicht. Er sieht so aus: konto/name.');
      const neu = await wolkeAbgleichen(standAus(stand), g.data, holen, github);
      await tresor.setzen('wolke', JSON.stringify(g.data));
      return { repo: g.data.repo, stand: JSON.stringify(neu) };
    },
    wolkeAbgleichen: async (stand) => {
      const z = await wolke();
      return z ? JSON.stringify(await wolkeAbgleichen(standAus(stand), z, holen, github)) : stand;
    },
    wolkeTrennen: () => tresor.setzen('wolke', ''),
    schliessen: () => zumachen(),
  };
  return {
    dienste,
    schliessen: () => {
      for (const a of laufend.values()) a.abort();
      abo.abbrechen();
      abgleich.beenden();
      lernordner.schliessen();
      sprache.schliessen();
      return terminals.enden();
    },
  };
}
