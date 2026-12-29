import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Der Teil von GitHub, den der automatische Abgleich benutzt, im Arbeitsspeicher nachgestellt. Es geht nichts ins Netz. */
export const TOKEN = 'github_pat_11TESTTESTTEST_nurfuerdentest0123456789';
export class Github {
  privat = true;
  darfSchreiben = true;
  gueltig = true;
  /** So oft kommt beim nächsten Schreiben ein anderes Gerät dazwischen */
  dazwischen: (() => string) | null = null;
  /** Ab dieser Größe fehlt der Inhalt in der Antwort, wie bei GitHub ab 1 MB */
  grenze = 1_000_000;
  staende: string[] = [];
  rufe: string[] = [];

  antworten(art: string, weg: string, auth: string, body: string): { status: number; json: unknown } {
    this.rufe.push(`${art} ${weg}`);
    if (!this.gueltig || auth !== `Bearer ${TOKEN}`) return { status: 401, json: { message: 'Bad credentials' } };
    if (weg === '/user') return { status: 200, json: { login: 'lernende' } };
    if (!weg.startsWith('/repos/lernende/englisch-lernstand')) return { status: 404, json: { message: 'Not Found' } };
    const rest = weg.slice('/repos/lernende/englisch-lernstand'.length);
    const n = this.staende.length;
    const b64 = (t: string) => Buffer.from(t, 'latin1').toString('base64').replace(/.{60}/g, '$&\n');
    if (!rest) return { status: 200, json: { private: this.privat } };
    if (rest === `/git/blobs/sha${n}`) return { status: 200, json: { content: b64(this.staende[n - 1]!) } };
    if (rest !== '/contents/lernstand.txt') return { status: 404, json: {} };
    if (art === 'GET') {
      if (!n) return { status: 404, json: { message: 'Not Found' } };
      const t = this.staende[n - 1]!;
      return { status: 200, json: { sha: `sha${n}`, size: t.length, content: t.length > this.grenze ? '' : b64(t) } };
    }
    if (!this.darfSchreiben) return { status: 403, json: { message: 'Resource not accessible by personal access token' } };
    if (this.dazwischen) {
      this.staende.push(this.dazwischen());
      this.dazwischen = null;
    }
    const d = JSON.parse(body) as { content: string; sha?: string };
    const jetzt = this.staende.length;
    if (jetzt && !d.sha) return { status: 422, json: { message: '"sha" wasn\'t supplied.' } };
    if (jetzt && d.sha !== `sha${jetzt}`) return { status: 409, json: { message: 'does not match' } };
    this.staende.push(Buffer.from(d.content, 'base64').toString('latin1'));
    return { status: jetzt ? 200 : 201, json: {} };
  }

  /** Als Ersatz für `fetch` */
  holen = async (adresse: string, o: RequestInit = {}): Promise<Response> => {
    const a = this.antworten(o.method ?? 'GET', new URL(adresse).pathname, new Headers(o.headers).get('authorization') ?? '', String(o.body ?? ''));
    return new Response(JSON.stringify(a.json), { status: a.status });
  };
  async server(): Promise<{ adresse: string; zu: () => void }> {
    const s = createServer(async (q, r) => {
      let roh = '';
      for await (const t of q) roh += t;
      const a = this.antworten(q.method!, q.url!, q.headers.authorization ?? '', roh);
      r.writeHead(a.status, { 'content-type': 'application/json' }).end(JSON.stringify(a.json));
    });
    await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
    return { adresse: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, zu: () => s.close() };
  }
}
