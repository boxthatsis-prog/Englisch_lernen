import { createHash } from 'node:crypto';
import { watch, type FSWatcher } from 'node:fs';
import { access, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Sicherung } from '../bruecke.ts';
import { ANLEITUNG, MITGENOMMEN, mitgenommenSchema, type Mitgenommen } from '../kern/lehrer.ts';
import { standSchema } from '../kern/stand.ts';
import { jsonLesen, jsonSchreiben, sicherSchreiben } from './ablage.ts';

const da = (p: string): Promise<boolean> => access(p).then(() => true, () => false);
const abdruck = (t: string): string => createHash('sha256').update(t).digest('hex');

/** Ordner in „Dokumente“, in dem Claude Code und Codex unterrichten. Er enthält nur Lernunterlagen, keinen Code. */
export class Lernordner {
  private waechter: FSWatcher | null = null;
  private uhr: ReturnType<typeof setTimeout> | undefined;
  private zuletzt = '';

  constructor(readonly ordner: string, private readonly merker: string, private readonly beiNeuem: (l: Mitgenommen[]) => void) {}

  async vorbereiten(u: { lernstand: string; lektion: string }): Promise<void> {
    await mkdir(path.join(this.ordner, '.claude'), { recursive: true });
    const gemerkt = ((await jsonLesen(this.merker).catch(() => null)) ?? {}) as Record<string, string>;
    // Hat der Nutzer die Anleitung geändert, bleibt seine Fassung.
    for (const name of ['CLAUDE.md', 'AGENTS.md']) {
      const datei = path.join(this.ordner, name);
      const alt = await readFile(datei, 'utf8').catch(() => null);
      if (alt !== null && alt !== ANLEITUNG && abdruck(alt) !== gemerkt[name]) continue;
      if (alt !== ANLEITUNG) await sicherSchreiben(datei, ANLEITUNG);
      gemerkt[name] = abdruck(ANLEITUNG);
    }
    await jsonSchreiben(this.merker, gemerkt);
    // Nur für diese eine Datei muss Claude Code nicht jedes Mal um Erlaubnis fragen: https://code.claude.com/docs/en/permissions
    const rechte = path.join(this.ordner, '.claude', 'settings.json');
    if (!(await da(rechte))) await jsonSchreiben(rechte, { permissions: { allow: [`Edit(./${MITGENOMMEN})`] } });
    await sicherSchreiben(path.join(this.ordner, 'lernstand.md'), u.lernstand);
    await sicherSchreiben(path.join(this.ordner, 'lektion.md'), u.lektion);
    this.zuletzt = await readFile(path.join(this.ordner, MITGENOMMEN), 'utf8').catch(() => '');
    this.waechter ??= watch(this.ordner, (_e, name) => {
      if (name !== null && name !== MITGENOMMEN) return;
      clearTimeout(this.uhr);
      this.uhr = setTimeout(() => void this.nachsehen(), 400);
    }).on('error', () => this.schliessen());
  }

  /** Nimmt neue Einträge auf. Halb geschriebene oder kaputte Dateien zählen nicht. */
  async nachsehen(): Promise<void> {
    const t = await readFile(path.join(this.ordner, MITGENOMMEN), 'utf8').catch(() => '');
    if (!t || t === this.zuletzt || t.length > 200_000) return;
    try {
      const r = mitgenommenSchema.safeParse(JSON.parse(t));
      if (!r.success) return;
      this.zuletzt = t;
      if (r.data.length) this.beiNeuem(r.data);
    } catch {
      /* noch nicht fertig geschrieben */
    }
  }

  schliessen(): void {
    clearTimeout(this.uhr);
    this.waechter?.close();
    this.waechter = null;
  }
}

const NAME = /^lernstand-\d{4}-\d{2}-\d{2}\.json$/;
const BEHALTEN = 21;

/** Je Tag eine Sicherung des Lernstands, die letzten 21 bleiben. */
export class Sicherungen {
  constructor(readonly ordner: string) {}

  async schreiben(roh: string): Promise<void> {
    const s = standSchema.parse(JSON.parse(roh));
    const d = new Date();
    const tag = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await sicherSchreiben(path.join(this.ordner, `lernstand-${tag}.json`), JSON.stringify(s));
    for (const alt of (await this.namen()).slice(BEHALTEN)) await rm(path.join(this.ordner, alt), { force: true });
  }
  private async namen(): Promise<string[]> {
    return (await readdir(this.ordner).catch(() => [])).filter((n) => NAME.test(n)).sort().reverse();
  }
  async liste(): Promise<Sicherung[]> {
    return Promise.all((await this.namen()).map(async (name) => {
      const s = await stat(path.join(this.ordner, name));
      return { name, zeit: s.mtimeMs, groesse: s.size };
    }));
  }
  lesen(name: string): Promise<string> {
    if (!NAME.test(name)) throw new Error('Diese Sicherung gibt es nicht.');
    return readFile(path.join(this.ordner, name), 'utf8');
  }
}
