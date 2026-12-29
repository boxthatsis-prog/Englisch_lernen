import { useEffect, useMemo, useRef, useState } from 'react';
import { STUFEN, type StufeId, type Wort } from '../../kern/inhalt.ts';
import { aktuelleLektion, LEKTIONEN, STUFEN_NAMEN, stufeVon } from '../../kern/kurs.ts';
import { jsonLesen, neuesWort, offeneFehler, systemUebungen, systemWort, uebungenLesen } from '../../kern/lehrer.ts';
import { eigeneListe, fehlerErledigen, wortLoeschen, wortMerken } from '../../kern/lernen.ts';
import { kartenId, mischen, ausFehler, ausUebung, wortAufgabe, type Aufgabe } from '../../kern/uebungen.ts';
import { abfrage, faellige, sitzt } from '../../kern/wiederholung.ts';
import { ruetteln } from '../geraet.ts';
import { eigenesWort, gibtEs, lektionHolen, PLAN, vokabelnZu, type Vokabel } from '../inhalte.ts';
import { fragen, kiBereit } from '../ki.ts';
import { frageMerken } from '../merker.ts';
import { ablegen, holen } from '../speicher.ts';
import { klingeln } from '../ton.ts';
import { buchen, fehlerMelden, lesen, melden, standAendern, useStand, zeitZaehlen } from '../zustand.ts';
import { KiTor } from '../teile/KiTor.tsx';
import { ModellWahl } from '../teile/ModellWahl.tsx';
import { gehe, hoerbar, Knopf, Kopf, Laden, Leer, Nurbild, useLaden } from '../teile/teile.tsx';
import { Symbol, type SymbolName } from '../teile/symbole.tsx';
import { Ergebnisseite, Runde } from './Runde.tsx';

export function Ueben({ was }: { was: string }) {
  switch (was) {
    case 'wiederholen': return <Wiederholen />;
    case 'fehler': return <Fehlerheft />;
    case 'fehlerrunde': return <Fehlerrunde />;
    case 'ki': return <KiUebungen />;
    case 'wortschatz': return <Wortschatz />;
    case 'blitz': return <Spiel nr="blitz" />;
    case 'paare': return <Spiel nr="paare" />;
    case 'hoeren': return <Spiel nr="hoeren" />;
    case 'sprechen': return <Spiel nr="sprechen" />;
    default: return <Uebersicht />;
  }
}

function Uebersicht() {
  const s = useStand();
  const offen = faellige(Object.values(s.karten).map((karte) => ({ karte }))).length;
  const fehler = Object.values(s.fehler).filter((f) => !f.erledigt).length;
  const punkt = (weg: string, symbol: SymbolName, name: string, dazu: string) => <li key={weg}><a href={`#/ueben/${weg}`}><Symbol name={symbol} /><span><strong>{name}</strong><small>{dazu}</small></span><Symbol name="weiter" /></a></li>;
  return (
    <div className="seite">
      <Kopf titel="Üben" />
      <section className="anzeige klein-anzeige">
        <p className="anzeige-klein">Wiederholen</p>
        <h2>{offen ? `${offen} ${offen === 1 ? 'Wort ist' : 'Wörter sind'} dran` : Object.keys(s.karten).length ? 'Alles wiederholt' : 'Noch nichts zu wiederholen'}</h2>
        <p className="anzeige-thema">{offen ? 'Jedes Wort kommt dann wieder, wenn du es sonst bald vergessen würdest.' : Object.keys(s.karten).length ? 'Die nächsten Wörter melden sich von selbst.' : 'Lern zuerst die Wörter einer Lektion. Danach fragt die App sie in wachsenden Abständen ab.'}</p>
        {offen > 0 && <Knopf art="haupt" hinten="weiter" onClick={() => gehe('ueben/wiederholen')}>{Math.min(20, offen)} Wörter wiederholen</Knopf>}
      </section>
      <h2>Spiele</h2>
      <ul className="menue">
        {punkt('blitz', 'blitz', 'Blitzrunde', 'So viele richtige Antworten wie möglich in 60 Sekunden')}
        {punkt('paare', 'karten', 'Paare', 'Englisch und Deutsch zusammenbringen')}
        {punkt('hoeren', 'ohr', 'Hör genau', 'Wörter und Sätze nur nach Gehör')}
        {punkt('sprechen', 'mund', 'Nachsprechen', 'Sätze aus deinen Lektionen sprechen und beurteilen lassen')}
      </ul>
      <h2>An deinen Fehlern arbeiten</h2>
      <ul className="menue">
        {punkt('fehlerrunde', 'ueben', 'Fehler wiederholen', fehler ? `${fehler} ${fehler === 1 ? 'Fehler ist' : 'Fehler sind'} noch offen` : 'Zurzeit ist keiner offen')}
        {punkt('ki', 'lehrer', 'Neue Übungen vom KI-Lehrer', 'Zehn Aufgaben, passend zu deinen letzten Fehlern')}
        {punkt('fehler', 'fehler', 'Fehlerheft', 'Alles zum Nachlesen, mit Erklärung')}
      </ul>
      <h2>Nachschlagen</h2>
      <ul className="menue">{punkt('wortschatz', 'buch', 'Wortschatz', 'Gelernte, eigene und alle Wörter des Kurses')}</ul>
    </div>
  );
}

/* ---------- Wiederholen ---------- */

const RUNDE = 20;
function Wiederholen() {
  const { da, fehler } = useLaden('wiederholen', async () => {
    const s = lesen().stand;
    const l = faellige(Object.entries(s.karten).map(([id, karte]) => ({ id, karte })));
    const v = (await vokabelnZu(s, l.map((x) => x.id))).slice(0, RUNDE);
    const alle = await umfeld(v);
    return v.map(({ id, lektion, wort }) => {
      const karte = s.karten[id]!;
      const wie = abfrage(karte, { ton: true, mikrofon: !!navigator.mediaDevices && s.karten[id]!.stabil > 10 });
      const satz = wort.satz !== wort.en;
      // Wer ein Wort sicher kennt, hört gleich den ganzen Satz.
      const a = wortAufgabe(lektion, wort, wie === 'hoeren' && satz && karte.stabil > 10 ? 'diktat' : wie === 'sprechen' && !satz ? 'schreiben' : wie, alle);
      return { ...a, karte: id };
    });
  });
  if (fehler) return <Leer titel="Das hat nicht geklappt"><p>{fehler}</p></Leer>;
  if (!da) return <Laden />;
  if (!da.length) return <Leer titel="Heute ist alles wiederholt"><p>Die nächsten Wörter melden sich, wenn es Zeit ist.</p><Knopf art="haupt" onClick={() => gehe('heute')}>Zurück zu Heute</Knopf></Leer>;
  return (
    <Runde aufgaben={da} zurueck="ueben" ende={(r) => {
      const rest = faellige(Object.values(lesen().stand.karten).map((karte) => ({ karte }))).length;
      return (
        <Ergebnisseite r={r} titel={rest ? `Noch ${rest} Wörter offen` : 'Alles wiederholt'}>
          {rest > 0 && <Knopf art="haupt" onClick={() => (gehe('ueben'), setTimeout(() => gehe('ueben/wiederholen')))}>Weiter wiederholen</Knopf>}
          <Knopf art={rest ? 'neben' : 'haupt'} onClick={() => gehe('heute')}>Zurück zu Heute</Knopf>
        </Ergebnisseite>
      );
    }} />
  );
}
/** Wörter derselben Lektionen, aus denen die falschen Antworten kommen */
async function umfeld(l: Vokabel[]): Promise<Wort[]> {
  const lektionen = [...new Set([...l.map((x) => x.lektion).filter(gibtEs), aktuelleLektion(lesen().stand)])].slice(0, 12);
  return [...(await Promise.all(lektionen.map(lektionHolen))).flatMap((x) => x.woerter), ...l.map((x) => x.wort)];
}

/* ---------- Spiele ---------- */

/** Bekannte Wörter, sonst die der aktuellen Lektion. Spiele ändern nichts am Wiederholungsplan. */
async function spielwoerter(): Promise<Vokabel[]> {
  const s = lesen().stand;
  const bekannt = mischen(Object.entries(s.karten).filter(([, k]) => k.mal > 0).map(([id]) => id)).slice(0, 60);
  const v = await vokabelnZu(s, bekannt);
  if (v.length >= 20) return v;
  const id = aktuelleLektion(s);
  const l = await lektionHolen(id);
  return [...v, ...mischen(l.woerter).filter((w) => !v.some((x) => x.wort.en === w.en)).map((wort) => ({ id: kartenId(id, wort), lektion: id, wort }))].slice(0, 60);
}
const ohneKarte = ({ karte: _karte, ...a }: Aufgabe): Aufgabe => a as Aufgabe;

function Spiel({ nr }: { nr: 'blitz' | 'paare' | 'hoeren' | 'sprechen' }) {
  const { da, fehler } = useLaden(nr, async () => {
    const v = await spielwoerter();
    return { v, alle: await umfeld(v) };
  });
  const [mal, setMal] = useState(0);
  const aufgaben = useMemo(() => {
    if (!da || nr === 'blitz') return [];
    const v = mischen(da.v);
    if (nr === 'paare') return [0, 1, 2, 3].map((i): Aufgabe => ({ id: `paare${i}`, lektion: v[i * 5]?.lektion ?? 'spiel', art: 'paare', paare: verschieden(v.slice(i * 5)).slice(0, 5) })).filter((a) => a.art === 'paare' && a.paare.length > 2);
    if (nr === 'sprechen') return v.filter((x) => x.wort.satz !== x.wort.en).slice(0, 8).map((x) => ohneKarte(wortAufgabe(x.lektion, x.wort, 'sprechen', da.alle)));
    return v.slice(0, 10).map((x, i) => ohneKarte(wortAufgabe(x.lektion, x.wort, i % 2 && x.wort.satz !== x.wort.en ? 'diktat' : 'hoeren', da.alle)));
  }, [da, nr, mal]);
  if (fehler) return <Leer titel="Das hat nicht geklappt"><p>{fehler}</p></Leer>;
  if (!da) return <Laden />;
  if (nr === 'blitz') return <Blitz key={mal} v={da.v} alle={da.alle} nochmal={() => setMal(mal + 1)} />;
  return <Runde key={mal} aufgaben={aufgaben} zurueck="ueben" ende={(r) => <Ergebnisseite r={r} titel={{ paare: 'Alle Paare gefunden', hoeren: 'Gut zugehört', sprechen: 'Gut gesprochen' }[nr]}><Knopf art="haupt" onClick={() => setMal(mal + 1)}>Noch eine Runde</Knopf><Knopf onClick={() => gehe('ueben')}>Fertig</Knopf></Ergebnisseite>} />;
}
const verschieden = (l: Vokabel[]): { en: string; de: string }[] => l.map((x) => ({ en: x.wort.en, de: x.wort.de })).filter((p, i, a) => a.findIndex((q) => q.en === p.en || q.de === p.de) === i);

const ZEIT = 60;
function Blitz({ v, alle, nochmal }: { v: Vokabel[]; alle: Wort[]; nochmal: () => void }) {
  const [lage, setLage] = useState<'bereit' | 'laeuft' | 'aus'>('bereit');
  const [rest, setRest] = useState(ZEIT);
  const [z, setZ] = useState({ richtig: 0, alle: 0, kette: 0, beste: 0 });
  const [rekord, setRekord] = useState(0);
  const [falsch, setFalsch] = useState<string | null>(null);
  const neu = () => wortAufgabe('spiel', v[Math.floor(Math.random() * v.length)]!.wort, Math.random() < 0.5 ? 'erkennen' : 'umgekehrt', alle) as Extract<Aufgabe, { art: 'wahl' }>;
  const [a, setA] = useState(neu);
  const wert = useRef(z);
  wert.current = z;
  useEffect(() => void holen<number>('blitzrekord').then((r) => setRekord(r ?? 0), () => undefined), []);
  useEffect(() => {
    if (lage !== 'laeuft') return;
    const zeit = zeitZaehlen();
    const ende = Date.now() + ZEIT * 1000;
    const u = setInterval(() => {
      const r = Math.max(0, Math.ceil((ende - Date.now()) / 1000));
      setRest(r);
      if (r) return;
      clearInterval(u);
      setLage('aus');
      klingeln('fertig');
      const w = wert.current;
      buchen({ punkte: w.richtig * 3, aufgaben: w.alle, richtig: w.richtig });
      if (w.richtig > rekord) void ablegen('blitzrekord', w.richtig).catch(() => undefined);
    }, 200);
    return () => (clearInterval(u), zeit());
  }, [lage]);
  const waehlen = (i: number) => {
    if (falsch !== null) return;
    const gut = i === a.richtig;
    const kette = gut ? z.kette + 1 : 0;
    setZ({ richtig: z.richtig + (gut ? 1 : 0), alle: z.alle + 1, kette, beste: Math.max(z.beste, kette) });
    ruetteln(gut ? 10 : [30, 40, 30]);
    if (gut) return setA(neu());
    // Eine falsche Antwort kostet einen Augenblick, in dem die richtige zu sehen ist.
    setFalsch(a.optionen[i]!);
    setTimeout(() => (setFalsch(null), setA(neu())), 1100);
  };
  useEffect(() => {
    const t = (e: KeyboardEvent) => lage === 'laeuft' && Number(e.key) >= 1 && Number(e.key) <= a.optionen.length && waehlen(Number(e.key) - 1);
    addEventListener('keydown', t);
    return () => removeEventListener('keydown', t);
  });
  if (lage === 'bereit')
    return <div className="seite"><Kopf titel="Blitzrunde" zurueck="ueben" /><p className="gross-text">60 Sekunden, deine bekannten Wörter, vier Antworten. Am PC gehen auch die Tasten 1 bis 4.</p>{rekord > 0 && <p>Dein Rekord auf diesem Gerät: <strong>{rekord}</strong> richtige Antworten.</p>}<Knopf art="haupt" onClick={() => setLage('laeuft')}>Los</Knopf></div>;
  if (lage === 'aus')
    return <div className="abschluss"><div className="ergebnis"><p className="tafel-zahl"><strong>{z.richtig}</strong> richtig</p><h1 tabIndex={-1} ref={(e) => e?.focus()}>{z.richtig > rekord ? 'Neuer Rekord' : 'Zeit ist um'}</h1><p>{z.alle} Antworten, längste Kette {z.beste}. {z.richtig <= rekord && `Dein Rekord steht bei ${rekord}.`}</p><div className="reihe"><Knopf art="haupt" onClick={nochmal}>Noch einmal</Knopf><Knopf onClick={() => gehe('ueben')}>Fertig</Knopf></div></div></div>;
  return (
    <div className="runde blitz">
      <header className="runde-kopf"><Nurbild symbol="kreuz" name="Beenden" onClick={() => gehe('ueben')} /><div className="strecke"><i style={{ width: `${(rest / ZEIT) * 100}%` }} /></div><span className="klein zahl" role="timer">{rest} s</span></header>
      <div className="runde-mitte"><div className="aufgabe">
        <p className="auftrag">{z.richtig} richtig{z.kette > 2 && `, ${z.kette} in Folge`}</p>
        <h1 className="gross" lang={a.sprache === 'en' ? 'de' : 'en'}>{a.frage}</h1>
        <div className="optionen" lang={a.sprache}>{a.optionen.map((o, i) => <button key={o} type="button" className={`option ${falsch !== null ? (i === a.richtig ? 'ja' : o === falsch ? 'nein' : 'aus') : ''}`} onClick={() => waehlen(i)}><kbd>{i + 1}</kbd><span>{o}</span></button>)}</div>
      </div></div>
    </div>
  );
}

/* ---------- Fehler ---------- */

function Fehlerrunde() {
  const [aufgaben] = useState(() => offeneFehler(lesen().stand, 10).map((f, i) => ausFehler(f, i)));
  if (!aufgaben.length) return <Leer titel="Kein Fehler offen"><p>Was du beim Üben, Schreiben oder Sprechen falsch machst, sammelt sich hier und lässt sich gezielt wiederholen.</p><Knopf art="haupt" onClick={() => gehe('ueben')}>Zurück</Knopf></Leer>;
  return <Runde aufgaben={aufgaben} zurueck="ueben" ende={(r) => <Ergebnisseite r={r} titel="Fehler bearbeitet" text="Was du richtig hattest, ist im Fehlerheft abgehakt."><Knopf art="haupt" onClick={() => gehe('ueben/fehler')}>Zum Fehlerheft</Knopf><Knopf onClick={() => gehe('ueben')}>Fertig</Knopf></Ergebnisseite>} />;
}

const HERKUNFT: Record<string, string> = { gespraech: 'Gespräch', text: 'Eigener Text', diktat: 'Diktat', ordnen: 'Satzbau', bedeutung: 'Bedeutung', wahl: 'Auswahl', tippen: 'Schreiben' };
function Fehlerheft() {
  const s = useStand();
  const [erledigte, setErledigte] = useState(false);
  const l = Object.entries(s.fehler).filter(([, f]) => !!f.erledigt === erledigte).sort(([, a], [, b]) => b.zeit - a.zeit);
  return (
    <div className="seite">
      <Kopf titel="Fehlerheft" zurueck="ueben" />
      <nav className="reiter" aria-label="Auswahl"><button type="button" aria-pressed={!erledigte} onClick={() => setErledigte(false)}>Offen</button><button type="button" aria-pressed={erledigte} onClick={() => setErledigte(true)}>Erledigt</button></nav>
      {!l.length && <p>{erledigte ? 'Hier steht, was du inzwischen richtig machst.' : 'Kein Fehler offen. Weiter so.'}</p>}
      {!erledigte && l.length > 0 && <Knopf art="haupt" onClick={() => gehe('ueben/fehlerrunde')}>{Math.min(10, l.length)} davon üben</Knopf>}
      <ul className="heft">
        {l.slice(0, 100).map(([id, f]) => (
          <li key={id}>
            <p className="klein">{HERKUNFT[f.art] ?? f.art}{gibtEs(f.lektion) && ` · ${STUFEN_NAMEN[stufeVon(f.lektion)].kurz}, Lektion ${Number(f.lektion.slice(3))}`}</p>
            {f.frage && f.frage !== f.antwort && !f.frage.includes('___') && <p>{f.frage}</p>}
            <p lang={f.art === 'bedeutung' ? 'de' : 'en'}>{f.antwort && <><s>{f.antwort}</s> </>}<strong>{f.richtig}</strong></p>
            {f.warum && <p className="warum">{f.warum}</p>}
            {!erledigte && <div className="reihe"><Knopf art="text" symbol="haken" onClick={() => standAendern((x) => fehlerErledigen(x, id))}>Kann ich jetzt</Knopf><Knopf art="text" symbol="lehrer" onClick={() => (frageMerken(`Aufgabe: ${f.frage}\nMeine Antwort: ${f.antwort || '(keine)'}\nRichtig wäre: ${f.richtig}\nErklär mir bitte, warum.`), gehe('lehrer'))}>Lehrer fragen</Knopf></div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function KiUebungen() {
  return <div className="seite"><Kopf titel="Neue Übungen vom KI-Lehrer" zurueck="ueben" /><KiTor><KiRunde /></KiTor></div>;
}
function KiRunde() {
  const [aufgaben, setAufgaben] = useState<Aufgabe[] | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const abbruch = useRef<AbortController | null>(null);
  useEffect(() => () => abbruch.current?.abort(), []);
  const machen = async () => {
    abbruch.current = new AbortController();
    setLaeuft(true);
    try {
      const r = await fragen(systemUebungen(lesen().stand), [{ rolle: 'nutzer', text: 'Please write the ten exercises now.' }], { signal: abbruch.current.signal });
      if (r.ende === 'abgebrochen') return;
      const l = uebungenLesen(r.text);
      if (l.length < 3) throw new Error('Die KI hat keine brauchbaren Aufgaben geliefert. Versuch es noch einmal oder wähl ein anderes Modell.');
      setAufgaben(l.map((u, i) => ausUebung(u, 'ki', i)));
    } catch (f) {
      fehlerMelden(f);
    } finally {
      setLaeuft(false);
    }
  };
  if (aufgaben) return <Runde aufgaben={aufgaben} zurueck="ueben" ende={(r) => <Ergebnisseite r={r} titel="Übungen geschafft"><Knopf art="haupt" onClick={() => setAufgaben(null)}>Neue Übungen</Knopf><Knopf onClick={() => gehe('ueben')}>Fertig</Knopf></Ergebnisseite>} />;
  const n = offeneFehler(lesen().stand).length;
  return (
    <>
      <p className="gross-text">{n ? `Der Lehrer schaut sich deine letzten ${n} Fehler an und schreibt dazu zehn neue Aufgaben.` : 'Du hast keine offenen Fehler. Der Lehrer schreibt zehn Aufgaben zu typischen Stolperstellen auf deinem Niveau.'}</p>
      <ModellWahl />
      {laeuft ? <><Laden text="Der Lehrer schreibt deine Aufgaben" /><Knopf onClick={() => abbruch.current?.abort()}>Abbrechen</Knopf></> : <Knopf art="haupt" onClick={() => void machen()}>Übungen schreiben lassen</Knopf>}
      <p className="klein">Jede Aufgabe wird vor dem Üben auf ihren Aufbau geprüft. Inhaltlich kann sich eine KI trotzdem irren. Dann hilft „Meine Antwort stimmt auch“.</p>
    </>
  );
}

/* ---------- Wortschatz ---------- */

function Wortschatz() {
  const s = useStand();
  const [welche, setWelche] = useState<'gelernt' | 'eigene' | StufeId>(Object.values(s.karten).some((k) => k.mal > 0) ? 'gelernt' : stufeVon(aktuelleLektion(s)));
  const [suche, setSuche] = useState('');
  const [mehr, setMehr] = useState(60);
  const [neu, setNeu] = useState(false);
  const kurs = STUFEN.includes(welche as StufeId);
  const { da, fehler } = useLaden(welche, async (): Promise<Vokabel[]> => {
    if (kurs) return (await Promise.all(LEKTIONEN.filter((x) => stufeVon(x) === welche).map(async (id) => (await lektionHolen(id)).woerter.map((wort) => ({ id: kartenId(id, wort), lektion: id, wort }))))).flat();
    return vokabelnZu(lesen().stand, Object.entries(lesen().stand.karten).filter(([, k]) => k.mal > 0).map(([id]) => id));
  });
  const eigene = eigeneListe(s);
  const alle: Vokabel[] = welche === 'eigene' ? eigene.map((w) => ({ id: `eigene/${w.id}`, lektion: 'eigene', wort: eigenesWort(w) })) : (da ?? []);
  const q = suche.trim().toLowerCase();
  const l = q ? alle.filter(({ wort }) => `${wort.en} ${wort.de}`.toLowerCase().includes(q)) : alle;
  const stand = (id: string) => {
    const k = s.karten[id];
    return !k?.mal ? 'neu' : sitzt(k) ? 'sitzt' : 'lernt';
  };
  return (
    <div className="seite">
      <Kopf titel="Wortschatz" zurueck="ueben"><Knopf symbol="plus" onClick={() => setNeu(!neu)}>Eigenes Wort</Knopf></Kopf>
      {neu && <Neuwort zu={() => (setNeu(false), setWelche('eigene'))} />}
      <div className="chips" role="group" aria-label="Welche Wörter">
        {([['gelernt', 'Gelernt'], ['eigene', `Eigene (${eigene.length})`], ...STUFEN.map((x) => [x, STUFEN_NAMEN[x].kurz])] as [typeof welche, string][]).map(([id, name]) => <button key={id} type="button" className="chip" aria-pressed={welche === id} onClick={() => (setWelche(id), setMehr(60))}>{name}</button>)}
      </div>
      <label className="suche"><Symbol name="suche" /><input type="search" value={suche} placeholder="Englisch oder Deutsch suchen" aria-label="Wörter suchen" onChange={(e) => setSuche(e.target.value)} /></label>
      {fehler ? <p>{fehler}</p> : !da && welche !== 'eigene' ? <Laden /> : <p className="klein" role="status">{l.length} {l.length === 1 ? 'Wort' : 'Wörter'}</p>}
      <ul className="woerterliste">
        {l.slice(0, mehr).map(({ id, lektion, wort: w }) => (
          <li key={id}>
            <Nurbild symbol="ton" name={`${w.en} anhören`} onClick={() => void hoerbar(w.en, { lektion })} />
            <details><summary><strong lang="en">{w.en}</strong><span>{w.de}</span><span className={`lage ${stand(id)}`}>{stand(id)}</span></summary>
              {w.satz !== w.en && <p lang="en">{w.satz} <Nurbild symbol="ton" name="Satz anhören" onClick={() => void hoerbar(w.satz, { lektion })} /></p>}
              {w.satz !== w.en && <p className="deutsch">{w.satzDe}</p>}
              {w.tipp && <p className="tipp">{w.tipp}</p>}
              {lektion === 'eigene' ? <Knopf art="text" symbol="muell" onClick={() => standAendern((x) => wortLoeschen(x, id.slice(7)))}>Löschen</Knopf> : gibtEs(lektion) && <a href={`#/lektion/${lektion}`}>{STUFEN_NAMEN[stufeVon(lektion)].kurz}, Lektion {Number(lektion.slice(3))}: <span lang="en">{PLAN.lektionen.find((x) => x.id === lektion)?.titel}</span></a>}
            </details>
          </li>
        ))}
      </ul>
      {l.length > mehr && <Knopf onClick={() => setMehr(mehr + 120)}>Mehr anzeigen</Knopf>}
    </div>
  );
}
function Neuwort({ zu }: { zu: () => void }) {
  const [w, setW] = useState({ en: '', de: '', satz: '', satzDe: '' });
  const [ki, setKi] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  useEffect(() => void kiBereit().then((x) => setKi(x === 'bereit'), () => undefined), []);
  const ergaenzen = async () => {
    setLaeuft(true);
    try {
      const r = await fragen(systemWort(lesen().stand), [{ rolle: 'nutzer', text: `English: ${w.en || '(missing)'}\nGerman: ${w.de || '(missing)'}` }]);
      const n = jsonLesen(r.text, neuesWort);
      if (!n) throw new Error('Die Antwort war nicht lesbar. Versuch es noch einmal.');
      setW({ en: w.en || n.en, de: w.de || n.de, satz: w.satz || n.satz, satzDe: w.satzDe || n.satzDe });
    } catch (f) {
      fehlerMelden(f);
    } finally {
      setLaeuft(false);
    }
  };
  const feld = (k: keyof typeof w, name: string, lang: string) => <label className="feld"><span>{name}</span><input lang={lang} value={w[k]} maxLength={300} autoCapitalize="off" onChange={(e) => setW({ ...w, [k]: e.target.value })} /></label>;
  return (
    <form className="kasten" onSubmit={(e) => { e.preventDefault(); if (!w.en.trim() || !w.de.trim()) return; standAendern((s) => wortMerken(s, w)); melden('gut', `„${w.en.trim()}“ ist gespeichert und kommt in die Wiederholung.`); zu(); }}>
      <div className="zweispaltig">{feld('en', 'Englisch', 'en')}{feld('de', 'Deutsch', 'de')}{feld('satz', 'Beispielsatz (freiwillig)', 'en')}{feld('satzDe', 'Übersetzung des Satzes', 'de')}</div>
      <div className="reihe"><Knopf art="haupt" type="submit" disabled={!w.en.trim() || !w.de.trim()}>Speichern</Knopf>{ki && <Knopf disabled={laeuft || (!w.en.trim() && !w.de.trim())} onClick={() => void ergaenzen()}>{laeuft ? 'Ergänzt …' : 'Rest von der KI ergänzen'}</Knopf>}<Knopf art="text" onClick={zu}>Abbrechen</Knopf></div>
    </form>
  );
}
