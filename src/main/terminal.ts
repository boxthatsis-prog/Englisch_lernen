import { execFile } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path from 'node:path';
import type * as Pty from 'node-pty';
import type { Programm } from '../bruecke.ts';
import { katalogLesen, schalter } from '../ki/aufwand.ts';
import type { Aufwand, KiModell } from '../ki/typen.ts';

/**
 * Lässt Claude Code oder Codex im Fenster „Lehrer“ laufen. Die Englisch-Werkstatt startet nur das unveränderte, vom Nutzer selbst
 * installierte Programm im Lernordner und reicht Tasten und Bildschirmausgabe durch. Die Anmeldung läuft allein dort.
 */
const windows = process.platform === 'win32';

/** Ein per Doppelklick gestartetes Programm kennt oft nicht alle Ordner, die das Terminal kennt. */
function suchordner(): string[] {
  const h = homedir();
  const mehr = windows
    ? [path.join(h, '.local', 'bin'), ...(process.env.APPDATA ? [path.join(process.env.APPDATA, 'npm')] : []), ...(process.env.LOCALAPPDATA ? [path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links')] : [])]
    : [path.join(h, '.local', 'bin'), path.join(h, '.npm-global', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'];
  // Nur feste Pfade: Ein relativer Eintrag könnte ein Programm aus dem Lernordner treffen.
  return [...new Set([...(process.env.PATH ?? '').split(path.delimiter), ...mehr].filter((o) => path.isAbsolute(o)))];
}

export function finden(name: string, ordner = suchordner(), endungen = windows ? ['.exe', '.cmd', '.bat'] : ['']): string | null {
  for (const o of ordner)
    for (const e of endungen) {
      const voll = path.join(o, name + e);
      try {
        accessSync(voll, constants.X_OK);
        if (statSync(voll).isFile()) return voll;
      } catch {
        /* nicht hier */
      }
    }
  return null;
}

export const terminalStand = (): Record<Programm, boolean> => ({ claude: !!finden('claude'), codex: !!finden('codex') });

/**
 * Der Ordnerpfad steht nie in einer Befehlszeile, er wird nur als Arbeitsordner übergeben. `zusatz` enthält nur Schalter,
 * keine freien Texte: cmd.exe würde Sonderzeichen darin ausführen.
 */
export function startart(plattform: NodeJS.Platform, programm: string, umgebung: NodeJS.ProcessEnv = process.env, zusatz: string[] = []): { datei: string; args: string[] | string; env: Record<string, string> } {
  if (!zusatz.every((s) => /^[\w./=[\]-]+$/.test(s))) throw new Error('Diese Angabe ist für den Start nicht erlaubt.');
  const p = plattform === 'win32' ? path.win32 : path.posix;
  const env: Record<string, string> = {};
  // Eigene Schalter von Electron und der Englisch-Werkstatt gehen das fremde Programm nichts an.
  for (const [k, w] of Object.entries(umgebung)) if (w !== undefined && !/^(ELECTRON_|ENGLISCH_|NODE_OPTIONS$)/i.test(k)) env[k] = w;
  const pfad = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  env[pfad] = [p.dirname(programm), env[pfad]].filter(Boolean).join(p.delimiter);
  env.TERM = 'xterm-256color';
  env.COLORTERM = 'truecolor';
  if (plattform !== 'win32') return { datei: programm, args: zusatz, env };
  // Verhindert, dass Windows ein gleichnamiges Programm aus dem Lernordner nimmt
  env.NoDefaultCurrentDirectoryInExePath = '1';
  // Mit npm installierte Programme sind .cmd-Dateien, die nur cmd.exe ausführen kann.
  return /\.(cmd|bat)$/i.test(programm) ? { datei: umgebung.ComSpec ?? 'cmd.exe', args: `/d /s /c "${[`"${programm}"`, ...zusatz].join(' ')}"`, env } : { datei: programm, args: zusatz, env };
}

/** Fragt das installierte Codex, welche Modelle und Stufen es kennt. Ohne Antwort bleibt nur die Auswahl in Codex selbst. */
export async function codexModelle(programm = finden('codex')): Promise<KiModell[]> {
  if (!programm) return [];
  const fragen = (zusatz: string[]) =>
    new Promise<KiModell[] | null>((ok) => {
      const { datei, args, env } = startart(process.platform, programm, process.env, ['debug', 'models', ...zusatz]);
      const fest = typeof args === 'string';
      execFile(datei, fest ? [args] : args, { cwd: homedir(), env, timeout: 10_000, maxBuffer: 32 * 1024 * 1024, windowsHide: true, windowsVerbatimArguments: fest }, (f, aus) => {
        try {
          ok(f ? null : katalogLesen(JSON.parse(aus)));
        } catch {
          ok(null);
        }
      });
    });
  // Ohne Netz oder Anmeldung hilft die mitgelieferte Liste.
  return (await fragen([])) ?? (await fragen(['--bundled'])) ?? [];
}

/** `ordner`: das Paket node-pty. Im fertigen Programm liegt es neben dem Archiv, weil Windows und macOS seine Hilfsprogramme als echte Dateien brauchen. */
export const ptyLaden = (ordner: string): typeof Pty => createRequire(path.join(ordner, 'package.json'))(ordner) as typeof Pty;

interface Sitzung {
  pty: Pty.IPty;
  puffer: string;
  welches: Programm;
  endet?: boolean;
  uhr?: ReturnType<typeof setTimeout>;
}

export class Terminals {
  private readonly l = new Map<string, Sitzung>();

  constructor(
    private readonly laden: () => typeof Pty,
    private readonly beiDaten: (sitzung: string, daten: string) => void,
    private readonly beiEnde: (sitzung: string, code: number) => void,
    private readonly suche: (n: string) => string | null = finden,
  ) {}

  starten(sitzung: string, welches: Programm, ordner: string, spalten: number, zeilen: number, modell = '', aufwand?: Aufwand, mehr: string[] = []): void {
    if (this.l.has(sitzung)) throw new Error('Dieses Terminal läuft schon.');
    if (this.l.size >= 4) throw new Error('Es laufen schon vier Terminals.');
    const programm = this.suche(welches);
    if (!programm) throw new Error(`${welches === 'claude' ? 'Claude Code' : 'Codex'} ist auf diesem Computer nicht installiert oder wurde nicht gefunden.`);
    const { datei, args, env } = startart(process.platform, programm, process.env, [...schalter(welches, modell, aufwand), ...mehr]);
    let pty: Pty.IPty;
    try {
      // useConptyDll: Der andere Weg startet beim Beenden einen Node-Hilfsprozess, und den sperrt die Härtung dieses Programms.
      pty = this.laden().spawn(datei, args, { name: 'xterm-256color', cwd: ordner, env, cols: spalten, rows: zeilen, ...(windows ? { useConpty: true, useConptyDll: true } : {}) });
    } catch (f) {
      throw new Error(`Das Terminal ließ sich nicht öffnen: ${(f as Error).message}`);
    }
    const s: Sitzung = { pty, puffer: '', welches };
    this.l.set(sitzung, s);
    const senden = () => {
      clearTimeout(s.uhr);
      s.uhr = undefined;
      const t = s.puffer;
      s.puffer = '';
      if (t) this.beiDaten(sitzung, t);
    };
    // Viele kleine Stücke gesammelt schicken
    pty.onData((t) => {
      s.puffer += t;
      if (s.puffer.length > 65_536) senden();
      else s.uhr ??= setTimeout(senden, 10);
    });
    pty.onExit(({ exitCode }) => {
      senden();
      if (this.l.delete(sitzung)) this.beiEnde(sitzung, exitCode);
    });
  }

  eingabe(sitzung: string, text: string): void {
    this.l.get(sitzung)?.pty.write(text);
  }

  groesse(sitzung: string, spalten: number, zeilen: number): void {
    try {
      this.l.get(sitzung)?.pty.resize(spalten, zeilen);
    } catch {
      /* gerade beendet */
    }
  }

  get laufend(): Set<Programm> {
    return new Set([...this.l.values()].map((s) => s.welches));
  }

  beenden(sitzung: string): void {
    const s = this.l.get(sitzung);
    // Windows verträgt es nicht, wenn dieselbe Konsole zweimal geschlossen wird.
    if (!s || (windows && s.endet)) return;
    s.endet = true;
    try {
      s.pty.kill();
    } catch {
      /* schon beendet */
    }
  }

  alleBeenden(): void {
    for (const s of [...this.l.keys()]) this.beenden(s);
  }

  /**
   * Beendet vor dem Programmende alle Terminals und wartet darauf; `null`, wenn keins läuft. Unter Windows meldet node-pty
   * das Ende aus einem eigenen Thread und reißt das Programm mit einem Absturz weg, wenn es sich dann schon abbaut.
   */
  enden(frist = 3000): Promise<void> | null {
    if (!this.l.size) return null;
    this.alleBeenden();
    const bis = Date.now() + frist;
    return new Promise((ok) => {
      const schauen = () => void (this.l.size && Date.now() < bis ? setTimeout(schauen, 50) : setTimeout(ok, windows ? 200 : 0));
      schauen();
    });
  }
}
