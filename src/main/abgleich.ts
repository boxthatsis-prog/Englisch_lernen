import { createServer, type Server } from 'node:http';
import { networkInterfaces } from 'node:os';
import type { AddressInfo } from 'node:net';
import { standSchema, zusammenfuehren, type Stand } from '../kern/stand.ts';
import { aufschliessen, codeZeigen, neuerCode, verschliessen } from '../kern/umschlag.ts';

/*
 * Abgleich mit dem Handy im selben WLAN. Der Empfänger ist nur offen, solange der Nutzer das Fenster dafür offen hat, höchstens fünf Minuten.
 * Beide Stände gehen verschlüsselt über die Leitung, der Code steht nur auf dem Bildschirm.
 */
export const PORT = 47_110;
const DAUER = 5 * 60_000;
const VERSUCHE = 10;
const GRENZE = 20_000_000;

/** Adressen dieses Rechners im Heimnetz */
export const adressen = (l = networkInterfaces()): string[] =>
  Object.values(l).flatMap((n) => (n ?? []).filter((x) => x.family === 'IPv4' && !x.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(x.address)).map((x) => x.address));

export class Abgleich {
  private server: Server | null = null;
  private uhr: ReturnType<typeof setTimeout> | undefined;

  /** `mitgeben`: was das Handy außer dem Stand bekommt, nämlich den Zugang zum automatischen Abgleich */
  constructor(private readonly fertig: (stand: string | null) => void, private readonly mitgeben: () => Promise<object> = async () => ({})) {}

  async starten(roh: string, port = PORT): Promise<{ adressen: string[]; code: string; port: number }> {
    this.beenden();
    let eigener = standSchema.parse(JSON.parse(roh)) as Stand;
    const code = neuerCode();
    let falsche = 0;
    const kopf = { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
    const s = createServer((q, r) => {
      if (q.method === 'OPTIONS') return void r.writeHead(204, { ...kopf, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'content-type' }).end();
      if (q.method !== 'POST' || q.url !== '/abgleich') return void r.writeHead(404, kopf).end();
      void (async () => {
        let t = '';
        for await (const x of q.setEncoding('utf8')) if ((t += x).length > GRENZE) return void r.writeHead(413, kopf).end();
        let klar: string;
        try {
          klar = await aufschliessen(t, code, 'hin');
        } catch {
          r.writeHead(403, kopf).end('Der Code stimmt nicht.');
          if (++falsche >= VERSUCHE) this.schluss();
          return;
        }
        const g = standSchema.safeParse(JSON.parse(klar));
        if (!g.success) return void r.writeHead(400, kopf).end('Dieser Lernstand passt nicht zu dieser Fassung des Programms. Bitte beide Geräte aktualisieren.');
        eigener = zusammenfuehren(eigener, g.data as Stand);
        const antwort = await verschliessen(JSON.stringify({ ...eigener, ...(await this.mitgeben()) }), code, 'zurueck');
        // Erst wenn die Antwort draußen ist: Danach schließt die Oberfläche den Empfänger und trennt alle Verbindungen.
        r.once('close', () => this.fertig(JSON.stringify(eigener)));
        r.writeHead(200, kopf).end(antwort);
      })().catch(() => void (r.headersSent || r.writeHead(400, kopf).end()));
    });
    await new Promise<void>((ok, nein) => s.once('error', (f: NodeJS.ErrnoException) => nein(new Error(f.code === 'EADDRINUSE' ? 'Der Abgleich läuft schon in einem anderen Fenster.' : `Der Abgleich startet nicht (${f.code}).`))).listen(port, '0.0.0.0', ok));
    this.server = s;
    this.uhr = setTimeout(() => this.schluss(), DAUER);
    this.uhr.unref();
    return { adressen: adressen(), code: codeZeigen(code), port: (s.address() as AddressInfo).port };
  }

  private schluss(): void {
    this.beenden();
    this.fertig(null);
  }

  beenden(): void {
    clearTimeout(this.uhr);
    this.server?.close();
    this.server?.closeAllConnections();
    this.server = null;
  }
}
