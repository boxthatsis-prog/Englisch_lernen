import { z } from 'zod';
import { standSchema, zusammenfuehren, type Stand } from './stand.ts';
import { ausText, entsiegeln, versiegeln, zuText } from './umschlag.ts';

/*
 * Automatischer Abgleich über ein eigenes, privates GitHub-Repo. Dort liegt eine einzige Datei mit dem Lernstand, gepackt und mit dem Passwort
 * des Nutzers verschlüsselt. Jedes Gerät holt sie, führt sie mit seinem Stand zusammen und legt das Ergebnis ab. Frühere Stände bleiben im Verlauf des Repos.
 * https://docs.github.com/en/rest/repos/contents
 */
export const zugangSchema = z.object({ repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/), schluessel: z.string().min(20).max(400).regex(/^[\x21-\x7e]+$/), passwort: z.string().min(10).max(200) });
export type WolkeZugang = z.infer<typeof zugangSchema>;
export type Holen = (adresse: string, o?: RequestInit) => Promise<Response>;

export const REPO = 'englisch-lernstand';
export const DATEI = 'lernstand.txt';
const ZWECK = 'englisch-lernstand/1';
const API = 'https://api.github.com';

/** Ohne Netz ist nichts kaputt: Der nächste Abgleich holt alles nach. */
export class KeinNetz extends Error {}

const strom = async (b: Uint8Array<ArrayBuffer>, durch: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(durch)).arrayBuffer());

export const packen = async (s: Stand, passwort: string): Promise<string> => zuText(await versiegeln(await strom(new TextEncoder().encode(JSON.stringify(s)), new CompressionStream('gzip')), passwort, ZWECK));
export async function auspacken(text: string, passwort: string): Promise<Stand> {
  let klar: Uint8Array<ArrayBuffer>;
  try {
    klar = await entsiegeln(ausText(text.trim()), passwort, ZWECK);
  } catch {
    throw new Error('Das Passwort passt nicht zum Lernstand im Repo. Nimm dasselbe Passwort wie auf dem anderen Gerät.');
  }
  const r = standSchema.safeParse(JSON.parse(new TextDecoder().decode(await strom(klar, new DecompressionStream('gzip')))));
  if (!r.success) throw new Error('Der Lernstand im Repo stammt aus einer neueren Fassung. Bitte aktualisiere die Englisch-Werkstatt auf diesem Gerät.');
  return r.data as Stand;
}

/** Gleicher Inhalt, auch wenn die Reihenfolge der Schlüssel eine andere ist */
export function gleich(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const k = Object.keys(x);
  return k.length === Object.keys(y).length && k.every((n) => n in y && gleich(x[n], y[n]));
}

async function rufen(holen: Holen, basis: string, weg: string, schluessel: string, o: RequestInit = {}): Promise<Response> {
  let r: Response;
  try {
    // GitHub erlaubt dem Browser, Antworten eine Minute lang aufzuheben. Hier zählt immer der neueste Stand.
    r = await holen(basis + weg, { ...o, cache: 'no-store', signal: AbortSignal.timeout(30_000), headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${schluessel}`, ...(o.body ? { 'Content-Type': 'application/json' } : {}) } });
  } catch {
    throw new KeinNetz('GitHub ist gerade nicht erreichbar. Der Abgleich wird später nachgeholt.');
  }
  if (r.status === 401) throw new Error('GitHub lehnt den Zugangsschlüssel ab. Vielleicht ist er abgelaufen oder gelöscht. Erstelle einen neuen und trag ihn ein.');
  if (r.status === 429 || (r.status === 403 && (r.headers.get('retry-after') || r.headers.get('x-ratelimit-remaining') === '0')) || r.status >= 500) throw new KeinNetz(`GitHub nimmt gerade nichts an (${r.status}). Der Abgleich wird später nachgeholt.`);
  return r;
}

/** Ergänzt den Kontonamen, wenn nur der Name des Repos angegeben ist. */
export async function repoFinden(repo: string, schluessel: string, holen: Holen, basis = API): Promise<string> {
  const name = repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, '') || REPO;
  if (name.includes('/')) return name;
  const r = await rufen(holen, basis, '/user', schluessel);
  if (!r.ok) throw new Error(`GitHub nennt den Kontonamen nicht (${r.status}). Gib das Repo als „konto/name“ an.`);
  return `${((await r.json()) as { login: string }).login}/${name}`;
}

async function ansehen({ repo, schluessel }: WolkeZugang, holen: Holen, basis: string): Promise<{ sha?: string; text: string }> {
  const r = await rufen(holen, basis, `/repos/${repo}/contents/${DATEI}`, schluessel);
  if (r.status === 404) return { text: '' };
  if (!r.ok) throw new Error(`Der Lernstand im Repo lässt sich nicht lesen (${r.status}).`);
  const d = (await r.json()) as { sha: string; content?: string; size: number };
  if (d.content || !d.size) return { sha: d.sha, text: d.content ? atob(d.content.replace(/\s/g, '')) : '' };
  // Über 1 MB liefert GitHub den Inhalt nur noch auf diesem Weg.
  const b = await rufen(holen, basis, `/repos/${repo}/git/blobs/${d.sha}`, schluessel);
  if (!b.ok) throw new Error(`Der Lernstand im Repo lässt sich nicht lesen (${b.status}).`);
  return { sha: d.sha, text: atob(((await b.json()) as { content: string }).content.replace(/\s/g, '')) };
}

/** Holt den Stand aus dem Repo, führt ihn mit dem eigenen zusammen und legt das Ergebnis ab, wenn es Neues enthält. */
export async function wolkeAbgleichen(eigener: Stand, zugang: WolkeZugang, holen: Holen, basis = API): Promise<Stand> {
  const { repo, schluessel, passwort } = zugang;
  const r = await rufen(holen, basis, `/repos/${repo}`, schluessel);
  if (r.status === 404 || r.status === 403) throw new Error(`Der Zugangsschlüssel gilt nicht für das Repo „${repo}“, oder es gibt das Repo nicht.`);
  if (!r.ok) throw new Error(`GitHub antwortet nicht wie erwartet (${r.status}).`);
  // Bei jedem Abgleich, denn ein Repo lässt sich auch später noch öffentlich stellen.
  if (((await r.json()) as { private?: boolean }).private !== true) throw new Error(`Das Repo „${repo}“ ist öffentlich. Dein Lernstand gehört in ein privates.`);
  for (let versuch = 0; ; versuch++) {
    const da = await ansehen(zugang, holen, basis);
    const fremder = da.text ? await auspacken(da.text, passwort) : null;
    const neu = fremder ? zusammenfuehren(eigener, fremder) : eigener;
    if (fremder && gleich(neu, fremder)) return neu;
    const a = await rufen(holen, basis, `/repos/${repo}/contents/${DATEI}`, schluessel, { method: 'PUT', body: JSON.stringify({ message: 'Lernstand', content: btoa(await packen(neu, passwort)), ...(da.sha ? { sha: da.sha } : {}) }) });
    if (a.ok) return neu;
    if (a.status === 403 || a.status === 404) throw new Error('Der Zugangsschlüssel darf in dieses Repo nicht schreiben. Er braucht bei „Contents“ das Recht „Read and write“.');
    // Das andere Gerät war schneller. Dann zählt dessen Stand mit.
    if (![409, 422].includes(a.status) || versuch >= 4) throw new Error(`Der Lernstand ließ sich nicht im Repo ablegen (${a.status}).`);
    await new Promise((ok) => setTimeout(ok, 300 * 2 ** versuch));
  }
}
