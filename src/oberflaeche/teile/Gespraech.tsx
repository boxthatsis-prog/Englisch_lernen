import { useEffect, useRef, useState } from 'react';
import type { Lektion } from '../../kern/inhalt.ts';
import { auswertungSchema, gespraechLesen, jsonLesen, systemAuswertung, systemFrage, systemGespraech, systemRollenspiel, type Auswertung, type Gespraechsantwort } from '../../kern/lehrer.ts';
import { fehlerMerken, wortMerken } from '../../kern/lernen.ts';
import type { KiNachricht } from '../../ki/typen.ts';
import { fragen } from '../ki.ts';
import { diktieren, erkennungStand, type Diktat } from '../mikrofon.ts';
import { sagen, still, vorspielen } from '../ton.ts';
import { aktiv, buchen, einstellen, fehlerMelden, lesen, melden, standAendern, useEinst, zeitZaehlen } from '../zustand.ts';
import { Absaetze, Knopf, Laden, Nurbild, Pegel } from './teile.tsx';
import { ModellWahl } from './ModellWahl.tsx';
import { StimmeLaden } from './StimmeLaden.tsx';
import { Symbol } from './symbole.tsx';

/* Gespräch mit dem KI-Lehrer: Rollenspiel zur Lektion, freies Gespräch oder Fragen auf Deutsch */

export type GespraechsArt = { art: 'rollenspiel'; l: Lektion; id: string } | { art: 'frei'; thema: string } | { art: 'frage'; vorgabe?: string };
interface Zeile extends KiNachricht {
  g?: Gespraechsantwort;
  gesprochen?: boolean;
  deutsch?: string;
  hinweis?: string;
}
const ANFANG = '[The conversation starts now. Say your first line.]';

export function Gespraech({ was, beiEnde }: { was: GespraechsArt; beiEnde?: (a: Auswertung | null) => void }) {
  const { vorlesen } = useEinst();
  const [zeilen, setZeilen] = useState<Zeile[]>(() => (was.art === 'rollenspiel' ? [{ rolle: 'ki', text: `<antwort>${was.l.sprechen.start}</antwort><geschafft>0</geschafft>`, g: { text: was.l.sprechen.start, geschafft: [] } }] : []));
  const [kommt, setKommt] = useState<string | null>(null);
  const [text, setText] = useState(was.art === 'frage' ? (was.vorgabe ?? '') : '');
  const [verdeckt, setVerdeckt] = useState(false);
  const [offen, setOffen] = useState<Set<number>>(new Set());
  const [hoert, setHoert] = useState<string | null>(null);
  const [fehlt, setFehlt] = useState(false);
  const [auswertung, setAuswertung] = useState<Auswertung | 'laedt' | null>(null);
  const abbruch = useRef<AbortController | null>(null);
  const diktat = useRef<Diktat | null>(null);
  const unten = useRef<HTMLDivElement>(null);
  const feld = useRef<HTMLTextAreaElement>(null);
  const weg = useRef(false);
  const englisch = was.art !== 'frage';
  const geschafft = new Set(zeilen.flatMap((z) => z.g?.geschafft ?? []));
  const gesagt = zeilen.filter((z) => z.rolle === 'nutzer').length;

  useEffect(() => {
    weg.current = false;
    const zeit = zeitZaehlen();
    if (was.art === 'rollenspiel' && lesen().einst.vorlesen) void vorspielen(was.l.sprechen.start, { lektion: was.id });
    if (was.art === 'frei' && !zeilen.length) void antwortHolen([]);
    return () => {
      weg.current = true;
      zeit();
      abbruch.current?.abort();
      diktat.current?.abbrechen();
      still();
    };
  }, []);
  useEffect(() => void unten.current?.scrollIntoView({ block: 'end', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), [zeilen.length, kommt === null, auswertung]);

  const system = (l: Zeile[]) => {
    const s = lesen().stand;
    const muendlich = l.some((z) => z.gesprochen);
    return was.art === 'frage' ? systemFrage(s) : was.art === 'frei' ? systemGespraech(s, was.thema, muendlich) : systemRollenspiel(s, was.l, muendlich);
  };
  const verlauf = (l: Zeile[]): KiNachricht[] => {
    const n = l.map(({ rolle, text }) => ({ rolle, text }));
    return n[0]?.rolle === 'nutzer' ? n : [{ rolle: 'nutzer', text: ANFANG }, ...n];
  };
  async function antwortHolen(l: Zeile[]): Promise<void> {
    abbruch.current = new AbortController();
    setKommt('');
    try {
      const r = await fragen(system(l), verlauf(l), { signal: abbruch.current.signal, beiText: (t) => (aktiv(), setKommt(englisch ? gespraechLesen(t).text : t)) });
      if (weg.current || r.ende === 'abgebrochen') return;
      const g = englisch ? gespraechLesen(r.text) : undefined;
      setZeilen([...l, { rolle: 'ki', text: r.text, ...(g ? { g } : {}), ...(r.hinweis ? { hinweis: r.hinweis } : {}) }]);
      if (g?.korrektur) {
        const k = g.korrektur;
        standAendern((s) => fehlerMerken(s, { art: 'gespraech', frage: k.falsch, antwort: k.falsch, richtig: k.richtig, warum: k.warum, lektion: was.art === 'rollenspiel' ? was.id : 'gespraech' }));
      }
      if (g && lesen().einst.vorlesen) void sagen(g.text);
    } catch (f) {
      // Die eigene Nachricht bleibt im Feld, damit nichts noch einmal getippt werden muss.
      const letzte = l.at(-1);
      if (letzte?.rolle === 'nutzer') {
        setZeilen(l.slice(0, -1));
        setText(letzte.text);
      }
      fehlerMelden(f);
    } finally {
      setKommt(null);
    }
  }
  const senden = (t: string, gesprochen = false) => {
    const sauber = t.trim();
    if (!sauber || kommt !== null) return;
    still();
    setText('');
    if (englisch) buchen({ aufgaben: 1, richtig: 1, punkte: gesprochen ? 12 : 8, gesprochen: gesprochen ? 1 : 0, geschrieben: gesprochen ? 0 : 1 });
    const l: Zeile[] = [...zeilen, { rolle: 'nutzer', text: sauber, gesprochen }];
    setZeilen(l);
    void antwortHolen(l);
  };
  const sprechen = async () => {
    if (diktat.current) return diktat.current.fertig();
    try {
      const s = await erkennungStand();
      if (s === 'fehlt') return setFehlt(true);
      if (s === 'geht-nicht') throw new Error('Dieses Gerät kann Gesprochenes nicht selbst aufschreiben. Tippe deine Antwort oder nimm das Mikrofon deiner Tastatur.');
      setHoert('');
      const d = await diktieren(setHoert);
      if (weg.current) return d.abbrechen();
      diktat.current = d;
      const t = await d.ende;
      if (weg.current) return;
      if (t) senden(t, true);
      else melden('hinweis', 'Ich habe nichts verstanden. Sprich etwas lauter oder näher am Mikrofon.');
    } catch (f) {
      fehlerMelden(f);
    } finally {
      diktat.current = null;
      setHoert(null);
    }
  };
  const uebersetzen = async (i: number) => {
    const z = zeilen[i]!;
    setZeilen((l) => l.map((x, k) => (k === i ? { ...x, deutsch: '…' } : x)));
    try {
      const r = await fragen('Translate the text into natural German. Answer with the translation only.', [{ rolle: 'nutzer', text: z.g!.text }]);
      setZeilen((l) => l.map((x, k) => (k === i ? { ...x, deutsch: r.text.trim() } : x)));
    } catch (f) {
      setZeilen((l) => l.map((x, k) => (k === i ? { ...x, deutsch: '' } : x)));
      fehlerMelden(f);
    }
  };
  const beenden = async () => {
    still();
    setAuswertung('laedt');
    try {
      const v = zeilen.map((z) => `${z.rolle === 'nutzer' ? 'Learner' : 'Partner'}: ${z.g?.text ?? z.text}`).join('\n');
      const r = await fragen(systemAuswertung(lesen().stand, was.art === 'rollenspiel' ? was.l : undefined), [{ rolle: 'nutzer', text: `Here is the conversation:\n\n${v}` }]);
      const a = jsonLesen(r.text, auswertungSchema);
      if (!a) throw new Error('Die Auswertung kam in einer Form, die ich nicht lesen kann. Versuch es noch einmal.');
      standAendern((s) => a.fehler.reduce((x, f) => fehlerMerken(x, { art: 'gespraech', frage: f.falsch, antwort: f.falsch, richtig: f.richtig, warum: f.warum, lektion: was.art === 'rollenspiel' ? was.id : 'gespraech' }), s));
      setAuswertung(a);
      beiEnde?.(a);
    } catch (f) {
      setAuswertung(null);
      fehlerMelden(f);
    }
  };

  return (
    <div className="gespraech">
      <div className="gespraech-kopf">
        <ModellWahl />
        {englisch && <button type="button" className="chip" aria-pressed={vorlesen} onClick={() => (einstellen({ vorlesen: !vorlesen }), still())}>Vorlesen</button>}
        {englisch && <button type="button" className="chip" aria-pressed={verdeckt} onClick={() => (setVerdeckt(!verdeckt), setOffen(new Set()))} title="Antworten nur hören. Ein Tipp zeigt den Text.">Nur hören</button>}
      </div>
      {was.art === 'rollenspiel' && <ol className="aufgabenliste" aria-label="Deine Aufgaben">{was.l.sprechen.aufgaben.map((a, i) => <li key={a} className={geschafft.has(i + 1) ? 'fertig' : ''}><Symbol name={geschafft.has(i + 1) ? 'haken' : 'weiter'} />{a}</li>)}</ol>}
      <div className="verlauf" aria-live="polite">
        {was.art === 'frage' && !zeilen.length && kommt === null && <p className="tipp">Frag auf Deutsch, was du willst: „Wann sagt man since und wann for?“, „Wie sage ich höflich nein?“ oder „Was heißt eigentlich kick the bucket?“</p>}
        {zeilen.map((z, i) => (
          <div key={i} className={`blase ${z.rolle}`}>
            <span className="unsichtbar">{z.rolle === 'ki' ? 'Lehrer: ' : 'Du: '}</span>
            {z.rolle === 'nutzer' ? <p lang={englisch ? 'en' : 'de'}>{z.text}</p>
              : !z.g ? <Absaetze text={z.text} />
              : verdeckt && !offen.has(i) ? <button type="button" className="aufdecken" onClick={() => setOffen(new Set([...offen, i]))}>Text zeigen</button>
              : <p lang="en">{z.g.text}</p>}
            {z.g && <div className="blase-knoepfe"><Nurbild symbol="ton" name="Vorlesen" onClick={() => void sagen(z.g!.text)} /><Nurbild symbol="langsam" name="Langsam vorlesen" onClick={() => void sagen(z.g!.text, { langsam: true })} />{z.deutsch ? null : <Knopf art="text" onClick={() => void uebersetzen(i)}>Deutsch</Knopf>}</div>}
            {z.deutsch && <p className="deutsch">{z.deutsch}</p>}
            {z.hinweis && <p className="klein">{z.hinweis}</p>}
            {zeilen[i + 1]?.g?.korrektur && z.rolle === 'nutzer' && <Verbesserung k={zeilen[i + 1]!.g!.korrektur!} />}
          </div>
        ))}
        {kommt !== null && <div className="blase ki"><p lang={englisch ? 'en' : 'de'}>{verdeckt && englisch ? '…' : kommt || <span className="denkt" role="status">Der Lehrer überlegt</span>}</p></div>}
        {auswertung === 'laedt' && <Laden text="Der Lehrer wertet das Gespräch aus" />}
        {auswertung && auswertung !== 'laedt' && <AuswertungKarte a={auswertung} />}
        <div ref={unten} />
      </div>
      {!(auswertung && auswertung !== 'laedt') && (
        <form className="eingabe" onSubmit={(e) => (e.preventDefault(), senden(text))}>
          {hoert !== null ? <p className="hoertext" lang="en" role="status">{hoert || 'Sprich jetzt auf Englisch.'}</p> : (
            <textarea ref={feld} rows={1} value={text} lang={englisch ? 'en' : 'de'} aria-label="Deine Nachricht" placeholder={englisch ? 'Schreib oder sprich Englisch' : 'Deine Frage'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); senden(text); } }} />
          )}
          {englisch && <button type="button" className={`mikro klein-mikro ${hoert !== null ? 'hoert' : ''}`} disabled={kommt !== null} onClick={() => void sprechen()} aria-label={hoert !== null ? 'Fertig gesprochen' : 'Sprechen'}>{hoert !== null ? <Pegel /> : <Symbol name="mikro" />}</button>}
          {kommt !== null ? <Knopf onClick={() => abbruch.current?.abort()}>Anhalten</Knopf> : <Knopf art="haupt" type="submit" disabled={!text.trim()}>Senden</Knopf>}
        </form>
      )}
      {englisch && gesagt >= 2 && !auswertung && kommt === null && <div className="unten"><Knopf hinten="weiter" onClick={() => void beenden()}>Gespräch auswerten</Knopf></div>}
      {fehlt && <StimmeLaden was="hoeren" zu={() => setFehlt(false)} danach={() => (setFehlt(false), void sprechen())} />}
    </div>
  );
}
const Verbesserung = ({ k }: { k: { falsch: string; richtig: string; warum: string } }) => (
  <div className="verbesserung"><p lang="en"><s>{k.falsch}</s> <strong>{k.richtig}</strong></p>{k.warum && <p>{k.warum}</p>}</div>
);

export function AuswertungKarte({ a }: { a: Auswertung }) {
  const [gemerkt, setGemerkt] = useState<Set<string>>(new Set());
  return (
    <section className="kasten auswertung">
      <h2>Auswertung</h2><p>{a.gesamt}</p>
      {a.gut.length > 0 && <><h3>Das war gut</h3><ul>{a.gut.map((g) => <li key={g}>{g}</li>)}</ul></>}
      {a.fehler.length > 0 && <><h3>Das übst du noch</h3>{a.fehler.map((f) => <Verbesserung key={f.falsch + f.richtig} k={f} />)}<p className="klein">Steht jetzt auch im Fehlerheft.</p></>}
      {a.woerter.length > 0 && <><h3>Nützliche Wörter</h3><ul className="neuewoerter">{a.woerter.map((w) => <li key={w.en}><span><strong lang="en">{w.en}</strong> {w.de}<small lang="en">{w.satz}</small></span><Knopf disabled={gemerkt.has(w.en)} onClick={() => (standAendern((s) => wortMerken(s, w)), setGemerkt(new Set([...gemerkt, w.en])))}>{gemerkt.has(w.en) ? 'Gemerkt' : 'Merken'}</Knopf></li>)}</ul></>}
      {a.tipp && <p className="tipp"><strong>Als Nächstes:</strong> {a.tipp}</p>}
    </section>
  );
}
