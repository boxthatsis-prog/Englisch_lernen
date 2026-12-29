import { useEffect, useMemo, useRef, useState } from 'react';
import { FIGUREN, type Frage, type Lektion, type Wort } from '../../kern/inhalt.ts';
import { LEKTIONEN, STUFEN_NAMEN } from '../../kern/kurs.ts';
import { PUNKTE, schrittAbschliessen } from '../../kern/lernen.ts';
import { lektionFertig, SCHRITTE, schrittFertig, type Schritt } from '../../kern/stand.ts';
import { ausUebung, kartenId, mischen, testRunde, woerterRunde, type Aufgabe } from '../../kern/uebungen.ts';
import { lektionHolen, PLAN } from '../inhalte.ts';
import { still, tonVorladen } from '../ton.ts';
import { aktiv, buchen, lesen, standAendern, useStand, zeitZaehlen } from '../zustand.ts';
import { Formatiert, gehe, hoerbar, Knopf, Kopf, Laden, Leer, Marke, Nurbild, TonKnoepfe, useLaden } from '../teile/teile.tsx';
import { SprechFeld } from '../teile/SprechFeld.tsx';
import { Symbol, type SymbolName } from '../teile/symbole.tsx';
import { Ergebnisseite, Runde, type RundenErgebnis } from './Runde.tsx';
import { SchreibSchritt } from './Schreiben.tsx';
import { SprechSchritt } from './Sprechen.tsx';

export const SCHRITT_NAMEN: Record<Schritt, { name: string; dazu: string; los: string; symbol: SymbolName }> = {
  woerter: { name: 'Neue Wörter', dazu: '25 Wörter in kleinen Gruppen', los: 'Wörter lernen', symbol: 'karten' },
  dialog: { name: 'Dialog hören', dazu: 'Zuhören und verstehen', los: 'Dialog hören', symbol: 'ohr' },
  grammatik: { name: 'Grammatik', dazu: 'Regel, Beispiele, Übungen', los: 'Grammatik lernen', symbol: 'regel' },
  lesen: { name: 'Lesen', dazu: 'Ein kurzer Text mit Fragen', los: 'Text lesen', symbol: 'buch' },
  aussprache: { name: 'Aussprache', dazu: 'Laute hören und nachsprechen', los: 'Aussprache üben', symbol: 'mund' },
  sprechen: { name: 'Sprechen', dazu: 'Rollenspiel mit dem KI-Lehrer', los: 'Rollenspiel beginnen', symbol: 'gespraech' },
  schreiben: { name: 'Schreiben', dazu: 'Eigener Text mit Korrektur', los: 'Text schreiben', symbol: 'stift' },
  test: { name: 'Abschlusstest', dazu: 'Bestanden ab 70 Prozent', los: 'Test machen', symbol: 'haken' },
};

export function LektionSeite({ id }: { id: string }) {
  const s = useStand();
  const l = PLAN.lektionen.find((x) => x.id === id)!;
  const stufe = id.slice(0, 2) as Lektion['stufe'];
  const naechster = SCHRITTE.find((x) => !schrittFertig(s, id, x));
  useEffect(() => tonVorladen(id), [id]);
  return (
    <div className="seite">
      <Kopf titel={l.titel} zurueck={`kurs/${stufe}`} klein={<><Marke stufe={stufe} /> Lektion {Number(id.slice(3))} · {l.thema}</>} />
      <section className="ziele"><h2>Nach dieser Lektion</h2><ul>{l.ziele.map((z) => <li key={z}>{z}</li>)}</ul></section>
      <ol className="stationen schritte">
        {SCHRITTE.map((x) => {
          const da = schrittFertig(s, id, x);
          const p = s.schritte[`${id}/${x}`]?.prozent;
          return (
            <li key={x} className={`${da ? 'fertig' : ''} ${x === naechster ? 'hier' : ''}`}>
              <a href={`#/lektion/${id}/${x}`}><span className="punkt" aria-hidden="true"><Symbol name={da ? 'haken' : SCHRITT_NAMEN[x].symbol} /></span>
                <span className="station"><strong>{SCHRITT_NAMEN[x].name}</strong><span>{x === 'grammatik' ? l.grammatik : SCHRITT_NAMEN[x].dazu}</span>{p !== undefined && (x === 'test' || x === 'grammatik') && <small>Bestes Ergebnis: {p} %</small>}</span></a>
            </li>
          );
        })}
      </ol>
      <p className="klein">Die Reihenfolge ist ein Vorschlag. Kannst du das alles schon, mach gleich den Test.</p>
    </div>
  );
}

export function SchrittSeite({ id, schritt }: { id: string; schritt: string }) {
  const { da: l, fehler } = useLaden(id, () => lektionHolen(id));
  useEffect(() => {
    tonVorladen(id);
    return still;
  }, [id]);
  if (fehler) return <Leer titel="Diese Lektion lässt sich nicht laden"><p>{fehler}</p><Knopf onClick={() => gehe(`lektion/${id}`)}>Zurück</Knopf></Leer>;
  if (!l) return <Laden />;
  const p = { l, id };
  switch (schritt) {
    case 'woerter': return <Woerter {...p} />;
    case 'dialog': return <Dialog {...p} />;
    case 'grammatik': return <Grammatik {...p} />;
    case 'lesen': return <Lesen {...p} />;
    case 'aussprache': return <Aussprache {...p} />;
    case 'sprechen': return <SprechSchritt {...p} />;
    case 'schreiben': return <SchreibSchritt {...p} />;
    case 'test': return <Test {...p} />;
    default: return <Leer titel="Diese Seite gibt es nicht"><Knopf onClick={() => gehe(`lektion/${id}`)}>Zur Lektion</Knopf></Leer>;
  }
}

export interface SchrittArt {
  l: Lektion;
  id: string;
}
export const abschliessen = (id: string, schritt: Schritt, prozent = 100): void => standAendern((s) => schrittAbschliessen(s, id, schritt, prozent));
const anteil = (r: RundenErgebnis) => (r.gesamt ? (r.richtig / r.gesamt) * 100 : 100);
/** Knöpfe am Ende eines Schritts: gleich weiter oder zurück zur Übersicht */
export function Danach({ id, schritt }: { id: string; schritt: Schritt }) {
  const n = SCHRITTE[SCHRITTE.indexOf(schritt) + 1];
  return <>{n && <Knopf art="haupt" hinten="weiter" onClick={() => gehe(`lektion/${id}/${n}`)}>{SCHRITT_NAMEN[n].name}</Knopf>}<Knopf onClick={() => gehe(`lektion/${id}`)}>Zur Lektion</Knopf></>;
}

/* ---------- Wörter ---------- */

const GRUPPE = 8;
function Woerter({ l, id }: SchrittArt) {
  const [s] = useState(() => lesen().stand);
  const neu = l.woerter.filter((w) => !s.karten[kartenId(id, w)]?.mal);
  const [gruppe] = useState<Wort[]>(() => (neu.length ? neu : mischen(l.woerter)).slice(0, GRUPPE));
  const [an, setAn] = useState(false);
  const aufgaben = useMemo(() => woerterRunde(l, gruppe, l.woerter), []);
  if (!an)
    return (
      <div className="seite">
        <Kopf titel="Neue Wörter" zurueck={`lektion/${id}`} klein={l.titel} />
        <p className="gross-text">{neu.length ? `Heute: ${gruppe.length} von ${neu.length} neuen Wörtern dieser Lektion.` : 'Du kennst alle Wörter dieser Lektion schon. Diese Runde frischt acht davon auf.'}</p>
        <ul className="wortvorschau" lang="en">{gruppe.map((w) => <li key={w.en}>{w.bild && <span aria-hidden="true">{w.bild}</span>} {w.en}</li>)}</ul>
        <div className="reihe"><Knopf art="haupt" onClick={() => setAn(true)}>Anfangen</Knopf>{neu.length > 0 && <Knopf art="text" onClick={() => { abschliessen(id, 'woerter'); gehe(`lektion/${id}`); }}>Kenne ich alle schon</Knopf>}</div>
      </div>
    );
  return (
    <Runde aufgaben={aufgaben} zurueck={`lektion/${id}`} ende={(r) => {
      const rest = l.woerter.filter((w) => !lesen().stand.karten[kartenId(id, w)]?.mal).length;
      if (!rest) abschliessen(id, 'woerter');
      return (
        <Ergebnisseite r={r} titel={rest ? `Noch ${rest} neue Wörter` : 'Alle Wörter dieser Lektion kennengelernt'} text="Die App fragt dich ab jetzt in wachsenden Abständen danach. So bleiben sie im Gedächtnis.">
          {rest > 0 && <Knopf art="haupt" onClick={() => (gehe(`lektion/${id}`), setTimeout(() => gehe(`lektion/${id}/woerter`)))}>Nächste Gruppe</Knopf>}
          {rest ? <Knopf onClick={() => gehe(`lektion/${id}`)}>Zur Lektion</Knopf> : <Danach id={id} schritt="woerter" />}
        </Ergebnisseite>
      );
    }} />
  );
}

/* ---------- Dialog ---------- */

const alsWahl = (f: Frage, id: string, i: number, art: string): Aufgabe => {
  const optionen = mischen(f.optionen);
  return { id: `${id}#${art}${i}`, lektion: id, ...(f.warum ? { warum: f.warum } : {}), art: 'wahl', auftrag: 'Was stimmt?', frage: f.frage, optionen, richtig: optionen.indexOf(f.optionen[f.richtig]!), sprache: 'en' };
};
function Dialog({ l, id }: SchrittArt) {
  const d = l.dialog;
  const [seite, setSeite] = useState<'hoeren' | 'fragen' | 'rolle'>('hoeren');
  const [text, setText] = useState(false);
  const [deutsch, setDeutsch] = useState<Set<number>>(new Set());
  const [spielt, setSpielt] = useState<number | null>(null);
  const [gehoert, setGehoert] = useState(false);
  const [rolle, setRolle] = useState('');
  const lauf = useRef(0);
  useEffect(() => zeitZaehlen(), []);
  useEffect(() => () => void lauf.current++, []);
  const name = (wer: keyof typeof FIGUREN) => d.namen?.[wer] ?? FIGUREN[wer].split(' ')[0]!;
  const alles = async (ab = 0) => {
    const ich = ++lauf.current;
    for (let i = ab; i < d.zeilen.length; i++) {
      if (ich !== lauf.current) return;
      setSpielt(i);
      aktiv();
      await hoerbar(d.zeilen[i]!.en, { lektion: id, wer: d.zeilen[i]!.wer });
      if (ich !== lauf.current) return;
      await new Promise((ok) => setTimeout(ok, 250));
    }
    if (ich === lauf.current) {
      setSpielt(null);
      setGehoert(true);
    }
  };
  const anhalten = () => {
    lauf.current++;
    still();
    setSpielt(null);
  };
  if (seite === 'fragen')
    return (
      <Runde aufgaben={d.fragen.map((f, i) => alsWahl(f, id, i, 'd'))} zurueck={`lektion/${id}`} ende={(r) => {
        abschliessen(id, 'dialog', anteil(r));
        return <Ergebnisseite r={r} titel="Dialog verstanden" text="Sprich jetzt eine Rolle nach. Das übt Aussprache und Satzmelodie zugleich."><Knopf art="haupt" onClick={() => setSeite('rolle')}>Rolle nachsprechen</Knopf><Danach id={id} schritt="dialog" /></Ergebnisseite>;
      }} />
    );
  if (seite === 'rolle') {
    const wer = [...new Set(d.zeilen.map((z) => z.wer))];
    if (!rolle) return <div className="seite"><Kopf titel="Welche Rolle sprichst du?" zurueck={`lektion/${id}`} /><div className="wahlkarten">{wer.map((w) => <button key={w} type="button" onClick={() => setRolle(w)}><strong>{name(w)}</strong><span>{d.zeilen.filter((z) => z.wer === w).length} Sätze</span></button>)}</div></div>;
    return <Runde aufgaben={d.zeilen.filter((z) => z.wer === rolle).map((z, i) => ({ id: `${id}#r${i}`, lektion: id, art: 'sprechen', text: z.en, de: z.de }))} zurueck={`lektion/${id}`} ende={(r) => <Ergebnisseite r={r} titel="Rolle gesprochen"><Danach id={id} schritt="dialog" /></Ergebnisseite>} />;
  }
  return (
    <div className="seite">
      <Kopf titel={d.titel} zurueck={`lektion/${id}`} klein="Dialog" />
      <p className="ort">{d.ort}</p>
      <div className="spieler">
        {spielt === null ? <Knopf art="haupt" symbol="ton" onClick={() => void alles()}>{gehoert ? 'Noch einmal hören' : 'Dialog abspielen'}</Knopf> : <Knopf art="haupt" symbol="stopp" onClick={anhalten}>Anhalten</Knopf>}
        <Knopf symbol="auge" aria-pressed={text} onClick={() => setText(!text)}>{text ? 'Text verbergen' : 'Text zeigen'}</Knopf>
      </div>
      {!text && <p className="tipp">Hör erst einmal ohne Text zu. Du musst nicht alles verstehen: Wer spricht, wo sind sie, worum geht es?</p>}
      {text ? (
        <ol className="dialog">
          {d.zeilen.map((z, i) => (
            <li key={i} className={`${z.wer} ${spielt === i ? 'spielt' : ''}`}>
              <span className="wer">{name(z.wer)}</span>
              <p lang="en">{z.en} <Nurbild symbol="ton" name={`Zeile von ${name(z.wer)} anhören`} onClick={() => (anhalten(), void hoerbar(z.en, { lektion: id, wer: z.wer }))} /></p>
              {deutsch.has(i) ? <p className="deutsch">{z.de}</p> : <button type="button" className="aufdecken" onClick={() => setDeutsch(new Set([...deutsch, i]))}>Deutsch</button>}
            </li>
          ))}
        </ol>
      ) : (
        <ol className="stumm" aria-hidden="true">{d.zeilen.map((z, i) => <li key={i} className={spielt === i ? 'spielt' : ''}><span>{name(z.wer)}</span><i style={{ width: `${Math.min(100, 20 + z.en.length)}%` }} /></li>)}</ol>
      )}
      <div className="unten"><Knopf art={gehoert ? 'haupt' : 'neben'} hinten="weiter" onClick={() => (anhalten(), setSeite('fragen'))}>Zu den Fragen</Knopf></div>
    </div>
  );
}

/* ---------- Grammatik ---------- */

function Grammatik({ l, id }: SchrittArt) {
  const g = l.grammatik;
  const [ueben, setUeben] = useState(false);
  const aufgaben = useMemo(() => l.uebungen.map((u, i) => ausUebung(u, id, i)), []);
  useEffect(() => zeitZaehlen(), []);
  if (ueben)
    return (
      <Runde aufgaben={aufgaben} zurueck={`lektion/${id}`} ende={(r) => {
        abschliessen(id, 'grammatik', anteil(r));
        return <Ergebnisseite r={r} titel={g.titel}><Danach id={id} schritt="grammatik" /></Ergebnisseite>;
      }} />
    );
  return (
    <div className="seite text">
      <Kopf titel={g.titel} zurueck={`lektion/${id}`} klein="Grammatik" />
      {g.erklaerung.map((e, i) => <p key={i} className="regel"><Formatiert text={e} /></p>)}
      {g.tabelle && (
        <div className="tabelle" role="region" aria-label="Übersicht" tabIndex={0}><table><thead><tr>{g.tabelle.kopf.map((k) => <th key={k} scope="col">{k}</th>)}</tr></thead><tbody>{g.tabelle.zeilen.map((z, i) => <tr key={i}>{z.map((x, k) => (k ? <td key={k}><Formatiert text={x} /></td> : <th key={k} scope="row"><Formatiert text={x} /></th>))}</tr>)}</tbody></table></div>
      )}
      <h2>Beispiele</h2>
      <ul className="beispiele">{g.beispiele.map((b) => <li key={b.en}><p lang="en">{b.en}</p><p className="deutsch">{b.de}</p><TonKnoepfe text={b.en} lektion={id} /></li>)}</ul>
      <h2>Typische Fallen</h2>
      <ul className="fallen">{g.fallen.map((f) => <li key={f.falsch}><p className="falsch" lang="en"><Symbol name="kreuz" /><span className="unsichtbar">Falsch: </span>{f.falsch}</p><p className="richtig" lang="en"><Symbol name="haken" /><span className="unsichtbar">Richtig: </span>{f.richtig}</p><p>{f.warum}</p></li>)}</ul>
      <div className="unten"><Knopf art="haupt" hinten="weiter" onClick={() => setUeben(true)}>{aufgaben.length} Übungen dazu</Knopf></div>
    </div>
  );
}

/* ---------- Lesen ---------- */

function Lesen({ l, id }: SchrittArt) {
  const t = l.lesen;
  const [fragen, setFragen] = useState(false);
  const [deutsch, setDeutsch] = useState<Set<number>>(new Set());
  useEffect(() => zeitZaehlen(), []);
  if (fragen)
    return (
      <Runde aufgaben={t.fragen.map((f, i) => alsWahl(f, id, i, 'l'))} zurueck={`lektion/${id}`} ende={(r) => {
        abschliessen(id, 'lesen', anteil(r));
        return <Ergebnisseite r={r} titel="Text verstanden"><Danach id={id} schritt="lesen" /></Ergebnisseite>;
      }} />
    );
  return (
    <div className="seite text">
      <Kopf titel={t.titel} zurueck={`lektion/${id}`} klein={t.art} />
      <article className="lesetext" lang="en">{t.absaetze.map((a, i) => (
        <div key={i}>
          <p>{a} <Nurbild symbol="ton" name="Absatz anhören" onClick={() => void hoerbar(a, { lektion: id })} /></p>
          {t.deutsch && (deutsch.has(i) ? <p className="deutsch" lang="de">{t.deutsch[i]}</p> : <button type="button" className="aufdecken" lang="de" onClick={() => setDeutsch(new Set([...deutsch, i]))}>Deutsch</button>)}
        </div>
      ))}</article>
      <details className="hilfen" open><summary>Worthilfen</summary><dl>{t.hilfe.map((h) => <div key={h.en}><dt lang="en">{h.en}</dt><dd>{h.de}</dd></div>)}</dl></details>
      <div className="unten"><Knopf art="haupt" hinten="weiter" onClick={() => setFragen(true)}>Zu den Fragen</Knopf></div>
    </div>
  );
}

/* ---------- Aussprache ---------- */

function Aussprache({ l, id }: SchrittArt) {
  const a = l.aussprache;
  const [seite, setSeite] = useState(0);
  const [da, setDa] = useState<Record<number, boolean>>({});
  useEffect(() => zeitZaehlen(), []);
  const fertig = () => {
    abschliessen(id, 'aussprache');
    gehe(`lektion/${id}/sprechen`);
  };
  const satz = a.saetze[seite - 1];
  return (
    <div className="seite text">
      <Kopf titel={a.titel} zurueck={`lektion/${id}`} klein={seite ? `Satz ${seite} von ${a.saetze.length}` : 'Aussprache'} />
      {!satz ? (
        <>
          <p className="regel"><Formatiert text={a.erklaerung} /></p>
          {a.paare && <><h2>Hör den Unterschied</h2><ul className="lautpaare">{a.paare.map(([x, y]) => <li key={x}>{[x, y].map((w) => <button key={w} type="button" className="option" lang="en" onClick={() => void hoerbar(w, { lektion: id })}><Symbol name="ton" /><span>{w}</span></button>)}</li>)}</ul><Hoerquiz paare={a.paare} id={id} /></>}
          <div className="unten"><Knopf art="haupt" hinten="weiter" onClick={() => setSeite(1)}>Sätze nachsprechen</Knopf></div>
        </>
      ) : (
        <>
          <SprechFeld key={seite} text={satz} lektion={id} beiErgebnis={() => { setDa({ ...da, [seite]: true }); buchen({ aufgaben: 1, richtig: 1, gesprochen: 1, punkte: PUNKTE.sprechen }); }} />
          <div className="unten">{seite < a.saetze.length ? <Knopf art={da[seite] ? 'haupt' : 'neben'} hinten="weiter" onClick={() => setSeite(seite + 1)}>Nächster Satz</Knopf> : <Knopf art={da[seite] ? 'haupt' : 'neben'} hinten="weiter" onClick={fertig}>Fertig</Knopf>}</div>
        </>
      )}
    </div>
  );
}
/** Zwei ähnliche Wörter, eins ist zu hören. Erst wer den Unterschied hört, kann ihn sprechen. */
function Hoerquiz({ paare, id }: { paare: [string, string][]; id: string }) {
  const neu = () => {
    const p = paare[Math.floor(Math.random() * paare.length)]!;
    return { p, ist: p[Math.random() < 0.5 ? 0 : 1] };
  };
  const [f, setF] = useState<ReturnType<typeof neu> | null>(null);
  const [wahl, setWahl] = useState('');
  const [z, setZ] = useState({ richtig: 0, alle: 0 });
  const weiter = () => {
    const n = neu();
    setF(n);
    setWahl('');
    void hoerbar(n.ist, { lektion: id });
  };
  return (
    <div className="kasten hoerquiz">
      <p><strong>Welches Wort hörst du?</strong>{z.alle > 0 && <span className="klein"> {z.richtig} von {z.alle} richtig</span>}</p>
      {f && <div className="reihe" lang="en"><Nurbild symbol="ton" name="Noch einmal hören" onClick={() => void hoerbar(f.ist, { lektion: id })} />{f.p.map((w) => <button key={w} type="button" className={`option ${wahl ? (w === f.ist ? 'ja' : w === wahl ? 'nein' : 'aus') : ''}`} disabled={!!wahl} onClick={() => (setWahl(w), setZ({ richtig: z.richtig + (w === f.ist ? 1 : 0), alle: z.alle + 1 }))}><span>{w}</span></button>)}</div>}
      {(!f || wahl) && <Knopf symbol="ohr" onClick={weiter}>{f ? 'Nächstes Wort' : 'Hörquiz starten'}</Knopf>}
    </div>
  );
}

/* ---------- Test ---------- */

function Test({ l, id }: SchrittArt) {
  const [an, setAn] = useState(false);
  const aufgaben = useMemo(() => testRunde(l, l.woerter), []);
  const war = useRef(lektionFertig(lesen().stand, id));
  if (!an)
    return (
      <div className="seite"><Kopf titel="Abschlusstest" zurueck={`lektion/${id}`} klein={l.titel} />
        <p className="gross-text">{aufgaben.length} Aufgaben zu Wörtern, Grammatik und Hören. Ab 70 Prozent ist die Lektion bestanden. Du kannst den Test beliebig oft machen, die Fragen wechseln.</p>
        <Knopf art="haupt" onClick={() => setAn(true)}>Test starten</Knopf></div>
    );
  return (
    <Runde test aufgaben={aufgaben} zurueck={`lektion/${id}`} ende={(r) => {
      const p = anteil(r);
      abschliessen(id, 'test', p);
      const ok = p >= 70;
      const n = LEKTIONEN[LEKTIONEN.indexOf(id) + 1];
      const stufeFertig = ok && !war.current && id.endsWith('-12');
      return (
        <Ergebnisseite r={r} titel={stufeFertig ? `Endstation: ${STUFEN_NAMEN[l.stufe].kurz} geschafft` : ok ? 'Lektion bestanden' : 'Noch nicht bestanden'}
          text={ok ? `${Math.round(p)} Prozent. ${l.ziele[0]} Das kannst du jetzt.` : `${Math.round(p)} Prozent, nötig sind 70. Schau dir die Fehler an und wiederhol die Grammatik oder die Wörter.`}>
          {ok && n ? <Knopf art="haupt" hinten="weiter" onClick={() => gehe(`lektion/${n}`)}>Nächste Lektion</Knopf> : !ok && <Knopf art="haupt" onClick={() => (gehe(`lektion/${id}`), setTimeout(() => gehe(`lektion/${id}/test`)))}>Test wiederholen</Knopf>}
          <Knopf onClick={() => gehe(`lektion/${id}`)}>Zur Lektion</Knopf>
        </Ergebnisseite>
      );
    }} />
  );
}
