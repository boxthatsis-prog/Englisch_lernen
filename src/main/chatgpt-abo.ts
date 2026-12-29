import { createHash, createPublicKey, randomBytes, randomUUID, timingSafeEqual, verify, type webcrypto } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { katalogLesen } from '../ki/aufwand.ts';
import type { AboStand, KiModell } from '../ki/typen.ts';
import { schlange } from './ablage.ts';
import { aboFehler, KiFehler } from '../ki/fehler.ts';

/**
 * ChatGPT-Abo über „Sign in with ChatGPT“, OpenAIs offiziellen Weg für private und quelloffene Programme auf dem eigenen Rechner.
 * Eigene Umsetzung nach der öffentlichen Anleitung: https://developers.openai.com/siwc/token-sharing-open-source
 * Die Anmeldung läuft im Browser bei OpenAI. Das Programm sieht nie ein Passwort und legt die Zugangsdaten nur im Tresor ab.
 */
const RECHTE = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const ABO_RECHT = 'chatgpt.tokens.use.direct';
const NEU = 'dynamic_agent_client';
const RUECKWEG = '/auth/callback';
const WARTEZEIT = 5 * 60_000;
/** So lange vor dem Ablauf wird der Zugang erneuert */
const VORLAUF = 5 * 60_000;

interface Ablage {
  holen(name: string): Promise<string>;
  setzen(name: string, wert: string): Promise<void>;
}

/** Bleibt auch nach dem Abmelden: OpenAI verlangt je Installation eine feste Kennung und je Konto dieselbe Registrierung. */
interface Verbindung {
  geraet: string;
  registrierung?: string;
  konto?: string;
  mail?: string;
  rechte?: string[];
  zugriff?: string;
  erneuern?: string;
  laeuftAb?: number;
}

interface Dienst {
  authorization_endpoint: string;
  token_endpoint: string;
  revocation_endpoint: string;
  jwks_uri: string;
}

const zufall = () => randomBytes(32).toString('base64url');
const gleich = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};
const SEITE = (text: string) => `<!doctype html><html lang="de"><meta charset="utf-8"><title>Englisch-Werkstatt</title><style>body{font:17px/1.5 system-ui;max-width:30rem;margin:18vh auto;padding:24px}</style><h1>Zurück zur Englisch-Werkstatt</h1><p>${text}</p></html>`;

export class ChatgptAbo {
  private reihe = schlange();
  private laufend: AbortController | null = null;
  private dienst: Promise<Dienst> | null = null;

  constructor(
    private readonly ablage: Ablage,
    private readonly browser: (adresse: string) => Promise<void>,
    private readonly aussteller = 'https://auth.openai.com',
    readonly api = 'https://api.openai.com/v1',
  ) {}

  private async lesen(): Promise<Verbindung> {
    // Unlesbar, etwa nach einem Umzug auf einen anderen Rechner: wie nicht angemeldet
    const roh = await this.ablage.holen('abo:openai').catch(() => '');
    return roh ? (JSON.parse(roh) as Verbindung) : { geraet: `urn:uuid:${randomUUID()}` };
  }
  private schreiben = (v: Verbindung): Promise<void> => this.ablage.setzen('abo:openai', JSON.stringify(v));

  async stand(): Promise<AboStand> {
    const v = await this.lesen();
    return { angemeldet: !!v.erneuern, freigabe: !!v.erneuern && !!v.rechte?.includes(ABO_RECHT), konto: v.erneuern ? (v.mail ?? '') : '', bekannt: !!v.registrierung };
  }

  private async abrufen(adresse: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await fetch(adresse, { redirect: 'error', ...init, signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(init.signal ? [init.signal] : [])]) });
    } catch (f) {
      if (init.signal?.aborted) throw f;
      throw new KiFehler('Keine Verbindung zu OpenAI. Bitte Internetverbindung prüfen.');
    }
  }

  /** Adressen aus OpenAIs öffentlicher Beschreibung. Alles, was nicht zum Aussteller gehört, wird abgelehnt. */
  private adressen(): Promise<Dienst> {
    this.dienst ??= (async () => {
      const r = await this.abrufen(`${this.aussteller}/.well-known/openid-configuration`);
      const d = (await r.json().catch(() => null)) as (Dienst & { issuer?: string }) | null;
      const passt = (a: unknown) => typeof a === 'string' && URL.parse(a)?.origin === this.aussteller;
      if (!r.ok || d?.issuer !== this.aussteller || ![d.authorization_endpoint, d.token_endpoint, d.revocation_endpoint, d.jwks_uri].every(passt)) throw new KiFehler('Die Anmeldung bei OpenAI ist gerade nicht erreichbar. Bitte später noch einmal versuchen.');
      return d;
    })().catch((f: unknown) => {
      this.dienst = null;
      throw f;
    });
    return this.dienst;
  }

  private async schein(felder: Record<string, string>, signal?: AbortSignal): Promise<Record<string, unknown>> {
    const r = await this.abrufen((await this.adressen()).token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams({ ...felder, resource: this.api }), ...(signal ? { signal } : {}) });
    const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) throw aboFehler(r.status, typeof d.error === 'string' ? d.error : (d.error as { code?: string } | undefined)?.code);
    return d;
  }

  private zugangsdaten(d: Record<string, unknown>, bisher?: string[]): Pick<Verbindung, 'rechte' | 'zugriff' | 'erneuern' | 'laeuftAb'> {
    const { access_token: zugriff, refresh_token: erneuern, expires_in: dauer, scope } = d;
    if (typeof zugriff !== 'string' || !zugriff || typeof erneuern !== 'string' || !erneuern || typeof dauer !== 'number' || dauer <= 0) throw new KiFehler('OpenAI hat unvollständige Zugangsdaten geschickt. Bitte noch einmal anmelden.');
    return { zugriff, erneuern, laeuftAb: Date.now() + dauer * 1000, rechte: typeof scope === 'string' ? scope.split(/\s+/).filter(Boolean) : (bisher ?? []) };
  }

  /** Prüft Unterschrift, Aussteller, Empfänger, Ablauf und Einmalwert des Ausweises. */
  private async ausweis(token: unknown, empfaenger: string, einmal: string): Promise<{ sub: string; mail: string }> {
    const falsch = () => new KiFehler('Die Anmeldung ließ sich nicht prüfen. Bitte noch einmal anmelden.');
    if (typeof token !== 'string') throw falsch();
    const [kopf, inhalt, unterschrift, ...rest] = token.split('.');
    if (!kopf || !inhalt || !unterschrift || rest.length) throw falsch();
    const r = await this.abrufen((await this.adressen()).jwks_uri);
    const schluessel = ((await r.json().catch(() => ({}))) as { keys?: (webcrypto.JsonWebKey & { kid?: string })[] }).keys ?? [];
    let k: { alg?: string; kid?: string };
    let a: { iss?: string; aud?: string | string[]; azp?: string; exp?: number; nonce?: string; sub?: string; email?: string };
    try {
      k = JSON.parse(Buffer.from(kopf, 'base64url').toString());
      a = JSON.parse(Buffer.from(inhalt, 'base64url').toString());
    } catch {
      throw falsch();
    }
    const jwk = schluessel.find((s) => s.kty === 'RSA' && s.kid === k.kid);
    const echt = k.alg === 'RS256' && !!jwk && verify('RSA-SHA256', Buffer.from(`${kopf}.${inhalt}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(unterschrift, 'base64url'));
    const fuerUns = Array.isArray(a.aud) ? a.aud.includes(empfaenger) && (a.aud.length === 1 || a.azp === empfaenger) : a.aud === empfaenger;
    if (!echt || !fuerUns || (a.azp !== undefined && a.azp !== empfaenger) || a.iss !== this.aussteller || typeof a.exp !== 'number' || a.exp * 1000 < Date.now() - 60_000 || typeof a.nonce !== 'string' || !gleich(a.nonce, einmal) || typeof a.sub !== 'string' || !a.sub) throw falsch();
    return { sub: a.sub, mail: typeof a.email === 'string' ? a.email : '' };
  }

  /** Wartet auf den Rücksprung des Browsers. Nur dieser Rechner erreicht die Adresse, und nur mit dem richtigen Einmalwert. */
  private async empfang(zustand: string, bekannt: string | undefined, signal: AbortSignal) {
    let gut!: (w: { code: string; registrierung: string }) => void;
    let schlecht!: (f: Error) => void;
    const ergebnis = new Promise<{ code: string; registrierung: string }>((a, b) => ([gut, schlecht] = [a, b]));
    ergebnis.catch(() => undefined);
    const server = createServer((req, res) => {
      const port = (server.address() as AddressInfo | null)?.port;
      const u = URL.parse(req.url ?? '/', `http://127.0.0.1:${port}`);
      for (const [n, w] of [['Cache-Control', 'no-store'], ['Referrer-Policy', 'no-referrer'], ['Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"], ['Content-Type', 'text/html; charset=utf-8']] as const) res.setHeader(n, w);
      if (req.method !== 'GET' || req.headers.host !== `127.0.0.1:${port}` || u?.pathname !== RUECKWEG) return void res.writeHead(404).end();
      const q = u.searchParams;
      // Fremde Aufrufe dürfen die laufende Anmeldung weder beenden noch übernehmen.
      if (!gleich(q.get('state') ?? '', zustand) || (q.has('iss') && q.get('iss') !== this.aussteller)) return void res.writeHead(400).end(SEITE('Diese Anmeldung gehört nicht zur Englisch-Werkstatt. Bitte im Programm neu beginnen.'));
      if (q.has('error')) {
        res.end(SEITE('Die Anmeldung wurde nicht abgeschlossen. Du kannst dieses Fenster schließen.'));
        return schlecht(aboFehler(undefined, q.get('error') ?? ''));
      }
      const code = q.get('code');
      const neu = q.get('client_id');
      const registrierung = neu ?? bekannt;
      if (!code || !registrierung || registrierung === NEU || !/^[\w-]{1,200}$/.test(registrierung) || (bekannt && neu && neu !== bekannt)) {
        res.end(SEITE('Die Anmeldung war unvollständig. Bitte im Programm noch einmal versuchen.'));
        return schlecht(new KiFehler('Die Anmeldung bei OpenAI war unvollständig. Bitte noch einmal versuchen.'));
      }
      res.end(SEITE('Die Englisch-Werkstatt prüft jetzt die Anmeldung. Du kannst dieses Fenster schließen.'));
      gut({ code, registrierung });
    });
    signal.addEventListener('abort', () => schlecht(new Error('abgebrochen')), { once: true });
    await new Promise<void>((ok, nein) => server.once('error', nein).listen(0, '127.0.0.1', ok));
    return {
      ergebnis,
      adresse: `http://127.0.0.1:${(server.address() as AddressInfo).port}${RUECKWEG}`,
      schliessen: () => {
        server.close();
        // Dem Browser Zeit lassen, die Abschlussseite zu laden
        setTimeout(() => server.closeAllConnections(), 1500).unref();
      },
    };
  }

  /** `anderes`: neu registrieren statt das zuletzt benutzte Konto wieder zu verbinden */
  async anmelden(anderes = false): Promise<void> {
    this.laufend?.abort();
    const abbruch = new AbortController();
    this.laufend = abbruch;
    const signal = AbortSignal.any([abbruch.signal, AbortSignal.timeout(WARTEZEIT)]);
    const alt = await this.lesen();
    await this.reihe(() => this.schreiben(alt));
    const bekannt = anderes ? undefined : alt.registrierung;
    const [zustand, einmal, pruefer] = [zufall(), zufall(), zufall()];
    const { authorization_endpoint } = await this.adressen();
    const e = await this.empfang(zustand, bekannt, signal);
    try {
      signal.throwIfAborted();
      const u = new URL(authorization_endpoint);
      u.search = new URLSearchParams({
        client_id: bekannt ?? NEU, response_type: 'code', redirect_uri: e.adresse, scope: RECHTE, resource: this.api, state: zustand, nonce: einmal,
        code_challenge_method: 'S256', code_challenge: createHash('sha256').update(pruefer).digest('base64url'), ext_agent_host_id: alt.geraet,
        ...(bekannt ? {} : { agent_name_hint: 'Englisch-Werkstatt' }),
        ...(bekannt && alt.mail ? { login_hint: alt.mail } : {}),
        // Angemeldet, aber ohne Erlaubnis für das Abo: noch einmal danach fragen
        ...(bekannt && alt.erneuern && !alt.rechte?.includes(ABO_RECHT) ? { prompt: 'consent' } : {}),
      }).toString();
      await this.browser(u.href);
      const { code, registrierung } = await e.ergebnis;
      // Die Registrierung gilt schon, auch wenn der nächste Schritt scheitert.
      if (!alt.erneuern) await this.reihe(() => this.schreiben(bekannt ? alt : { geraet: alt.geraet, registrierung }));
      const d = await this.schein({ grant_type: 'authorization_code', client_id: registrierung, code, code_verifier: pruefer, redirect_uri: e.adresse }, signal);
      const wer = await this.ausweis(d.id_token, registrierung, einmal);
      if (bekannt && alt.konto && wer.sub !== alt.konto) throw new KiFehler('Das ist ein anderes ChatGPT-Konto als bisher. Wähle „Anderes Konto“, um zu wechseln.');
      const neu = this.zugangsdaten(d);
      signal.throwIfAborted();
      await this.reihe(() => this.schreiben({ geraet: alt.geraet, registrierung, konto: wer.sub, mail: wer.mail, ...neu }));
    } catch (f) {
      if (signal.aborted) throw new KiFehler(abbruch.signal.aborted ? 'Anmeldung abgebrochen.' : 'Die Anmeldung hat zu lange gedauert. Bitte noch einmal beginnen.');
      throw f;
    } finally {
      e.schliessen();
      if (this.laufend === abbruch) this.laufend = null;
    }
  }

  abbrechen(): void {
    this.laufend?.abort();
  }

  /** Beendet die Sitzung bei OpenAI und löscht die Zugangsdaten hier. Liefert false, wenn OpenAI das Ende nicht bestätigt hat. */
  abmelden(): Promise<boolean> {
    this.abbrechen();
    return this.reihe(async () => {
      const v = await this.lesen();
      let bestaetigt = !v.erneuern;
      for (let i = 0; i < 2 && !bestaetigt; i++) {
        bestaetigt = await this.adressen()
          .then((d) => this.abrufen(d.revocation_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: v.erneuern!, token_type_hint: 'refresh_token', client_id: v.registrierung! }) }))
          .then((r) => r.status === 200, () => false);
      }
      await this.schreiben({ geraet: v.geraet, ...(v.registrierung ? { registrierung: v.registrierung } : {}), ...(v.konto ? { konto: v.konto } : {}) });
      return bestaetigt;
    });
  }

  /** Gültiger Zugang für eine Anfrage. Erneuerungen laufen nacheinander, weil jede den vorigen Schein ungültig macht. */
  zugriff(): Promise<string> {
    return this.reihe(async () => {
      const v = await this.lesen();
      if (!v.erneuern || !v.registrierung) throw new KiFehler('Bitte zuerst in den Einstellungen mit ChatGPT anmelden.');
      if (!v.rechte?.includes(ABO_RECHT)) throw new KiFehler('Du bist angemeldet, hast die Nutzung deines Abos aber noch nicht erlaubt. Das geht in den Einstellungen.');
      const gueltig = (v.laeuftAb ?? 0) - Date.now();
      if (v.zugriff && gueltig > VORLAUF) return v.zugriff;
      try {
        const neu = { ...v, ...this.zugangsdaten(await this.schein({ grant_type: 'refresh_token', client_id: v.registrierung, refresh_token: v.erneuern }), v.rechte) };
        await this.schreiben(neu);
        return neu.zugriff!;
      } catch (f) {
        if (f instanceof KiFehler && f.neuAnmelden) {
          const { zugriff: _z, erneuern: _e, laeuftAb: _l, ...rest } = v;
          await this.schreiben(rest);
        } else if (v.zugriff && gueltig > 30_000) return v.zugriff;
        throw f;
      }
    });
  }

  /** Modelle, die OpenAI für dieses Konto zur Auswahl vorsieht, in OpenAIs Reihenfolge */
  async modelle(): Promise<KiModell[]> {
    const r = await this.abrufen(`${this.api}/models`, { headers: { authorization: `Bearer ${await this.zugriff()}`, accept: 'application/json' } });
    const d = (await r.json().catch(() => ({}))) as { error?: { code?: string } };
    if (!r.ok) throw aboFehler(r.status, d.error?.code);
    const l = katalogLesen(d);
    if (!l) throw new KiFehler('OpenAI hat eine unerwartete Modellliste geschickt. Bitte später noch einmal versuchen.');
    return l;
  }
}
