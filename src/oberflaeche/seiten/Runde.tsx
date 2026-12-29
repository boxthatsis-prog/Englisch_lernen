import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { pruefen, pruefenDeutsch, type Ergebnis } from '../../kern/antwort.ts';
import { dochRichtig, PUNKTE, type Versuch } from '../../kern/lernen.ts';
import type { Stand } from '../../kern/stand.ts';
import { mischen, nochmal, ohneSprechen, type Aufgabe } from '../../kern/uebungen.ts';
import { ruetteln } from '../geraet.ts';
import { BEKANNT } from '../inhalte.ts';
import { klingeln, still, verzeichnis } from '../ton.ts';
import { lesen, melden, standAendern, useEinst, versuch, zeitZaehlen } from '../zustand.ts';
import { Fenster, gehe, hoerbar, Knopf, linie, Nurbild, TonKnoepfe, useLaden } from '../teile/teile.tsx';
import { SprechFeld } from '../teile/SprechFeld.tsx';
import { Symbol } from '../teile/symbole.tsx';
import { frageMerken } from '../merker.ts';

/* Der Übungsläufer: Er zeigt Aufgaben nacheinander, prüft, erklärt und holt Falsches am Ende noch einmal. */

export interface RundenErgebnis {
  richtig: number;
  gesamt: number;
  punkte: number;
  falsch: Aufgabe[];
}
interface Urteil {
  art: 'richtig' | 'tippfehler' | 'falsch';
  antwort: string;
  e?: Ergebnis;
}

export function Runde({ aufgaben, zurueck, ende, test, farbe }: { aufgaben: Aufgabe[]; zurueck: string; ende: (r: RundenErgebnis) => ReactNode; test?: boolean; farbe?: string }) {
  const [reihe, setReihe] = useState(() => aufgaben.map((a) => ({ a, erster: true })));
  const [nr, setNr] = useState(0);
  const [urteil, setUrteil] = useState<Urteil | null>(null);
  const [abbruch, setAbbruch] = useState(false);
  const zaehler = useRef<RundenErgebnis>({ richtig: 0, gesamt: 0, punkte: 0, falsch: [] });
  const seit = useRef(performance.now());
  const letzter = useRef<{ vorher: Stand; versuch: Versuch } | null>(null);
  const unten = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const weg = zeitZaehlen();
    return () => (weg(), still());
  }, []);
  useEffect(() => {
    seit.current = performance.now();
  }, [nr]);
  const jetzt = reihe[nr];

  const werten = (art: Urteil['art'], antwort: string, e?: Ergebnis) => {
    if (!jetzt || urteil) return;
    const { a, erster } = jetzt;
    const v: Versuch = { aufgabe: a, urteil: art, antwort, erster, dauer: performance.now() - seit.current };
    letzter.current = { vorher: lesen().stand, versuch: v };
    versuch(v);
    if (erster) {
      zaehler.current.gesamt++;
      if (art !== 'falsch') zaehler.current.richtig++;
      else zaehler.current.falsch.push(a);
    }
    zaehler.current.punkte += art === 'falsch' ? 1 : erster ? PUNKTE[a.art] : 3;
    klingeln(art === 'falsch' ? 'falsch' : 'gut');
    ruetteln(art === 'falsch' ? [30, 60, 30] : 15);
    if (art === 'falsch' && !test) setReihe((r) => [...r, { a: nochmal(a), erster: false }]);
    setUrteil({ art, antwort, ...(e ? { e } : {}) });
  };
  /** Gerade nicht sprechen können ist kein Fehler: Für den Rest der Runde wird geschrieben statt gesprochen. */
  const stumm = () => setReihe((r) => r.map((x, i) => (i < nr ? x : { ...x, a: ohneSprechen(x.a) })));
  const weiter = () => {
    still();
    setUrteil(null);
    setNr((n) => n + 1);
  };
  /** Die Prüfung kennt nicht jede richtige Antwort. Der Lernende hat das letzte Wort. */
  const stimmtDoch = () => {
    const v = letzter.current;
    if (!v || !urteil) return;
    standAendern((s) => dochRichtig(s, v.vorher, lesen().einst.geraet, v.versuch));
    if (v.versuch.erster) {
      zaehler.current.richtig++;
      zaehler.current.falsch = zaehler.current.falsch.filter((x) => x !== v.versuch.aufgabe);
    }
    if (!test) setReihe((r) => r.slice(0, -1));
    setUrteil({ art: 'richtig', antwort: urteil.antwort });
  };
  useEffect(() => {
    if (urteil) unten.current?.querySelector<HTMLButtonElement>('.haupt')?.focus();
  }, [urteil]);

  if (!jetzt) return <Abschluss inhalt={() => ende(zaehler.current)} />;
  const { a } = jetzt;
  const aufgabe = { key: `${nr}`, fertig: !!urteil, werten };
  return (
    <div className="runde" style={farbe ? linie(farbe) : undefined}>
      <header className="runde-kopf">
        <Nurbild symbol="kreuz" name="Runde beenden" onClick={() => (nr > 0 ? setAbbruch(true) : gehe(zurueck))} />
        <div className="strecke" role="progressbar" aria-label="Fortschritt der Runde" aria-valuemin={0} aria-valuemax={reihe.length} aria-valuenow={nr + (urteil ? 1 : 0)}><i style={{ width: `${((nr + (urteil ? 1 : 0)) / reihe.length) * 100}%` }} /></div>
        <span className="klein zahl">{nr + 1} / {reihe.length}</span>
      </header>
      <div className="runde-mitte">
        {!jetzt.erster && <p className="nochmal">Noch einmal, das saß vorhin nicht.</p>}
        {a.art === 'neu' ? <Neu key={nr} a={a} weiter={weiter} />
          : a.art === 'wahl' ? <Wahl a={a} urteil={urteil} {...aufgabe} />
          : a.art === 'tippen' ? <Tippen a={a} {...aufgabe} />
          : a.art === 'ordnen' ? <Ordnen a={a} {...aufgabe} />
          : a.art === 'diktat' ? <Diktat a={a} {...aufgabe} />
          : a.art === 'sprechen' ? <Sprechen a={a} {...aufgabe} stumm={stumm} />
          : <Paare a={a} {...aufgabe} />}
      </div>
      <div className={`rueck ${urteil?.art ?? ''}`} ref={unten} role="status">
        {urteil && <Rueckmeldung a={a} u={urteil} weiter={weiter} stimmtDoch={stimmtDoch} />}
      </div>
      {abbruch && (
        <Fenster titel="Runde beenden?" zu={() => setAbbruch(false)}>
          <p>Was du schon geübt hast, bleibt gespeichert. Die Runde selbst beginnt beim nächsten Mal von vorn.</p>
          <div className="reihe"><Knopf art="haupt" onClick={() => setAbbruch(false)}>Weiter üben</Knopf><Knopf onClick={() => gehe(zurueck)}>Beenden</Knopf></div>
        </Fenster>
      )}
    </div>
  );
}
function Abschluss({ inhalt }: { inhalt: () => ReactNode }) {
  // Nur einmal bauen: Beim Abschluss wird der Lernstand geändert.
  const [da] = useState(inhalt);
  useEffect(() => klingeln('fertig'), []);
  return <div className="abschluss">{da}</div>;
}

function Rueckmeldung({ a, u, weiter, stimmtDoch }: { a: Aufgabe; u: Urteil; weiter: () => void; stimmtDoch: () => void }) {
  const loesung = u.e?.loesung ?? (a.art === 'wahl' ? a.optionen[a.richtig]! : '');
  const ganz = a.art === 'tippen' && a.luecke ? a.frage.replace('___', loesung) : loesung;
  const zeigen = u.art !== 'richtig' || (u.e && u.antwort !== loesung && a.art !== 'diktat') || (a.art === 'wahl' && a.sprache === 'en');
  return (
    <>
      <p className="rueck-titel"><Symbol name={u.art === 'falsch' ? 'kreuz' : 'haken'} />{u.art === 'richtig' ? LOB[Math.floor(Math.random() * LOB.length)] : u.art === 'tippfehler' ? 'Richtig, nur ein Tippfehler' : 'Noch nicht'}</p>
      {zeigen && ganz && a.art !== 'paare' && a.art !== 'sprechen' && (
        <p className="loesung">
          <span lang={a.art === 'wahl' || a.art === 'tippen' ? a.sprache : 'en'}>{u.e && u.art !== 'richtig' && !(a.art === 'tippen' && a.luecke) ? u.e.abgleich.map((w, i) => <span key={i} className={w.ok ? '' : 'anders'}>{w.wort} </span>) : a.art === 'wahl' && a.frage.includes('___') ? a.frage.replace('___', loesung) : ganz}</span>
          {(a.art !== 'tippen' && a.art !== 'wahl') || a.sprache === 'en' ? <Nurbild symbol="ton" name="Lösung anhören" onClick={() => void hoerbar(ganz.includes('___') ? loesung : a.art === 'wahl' && a.frage.includes('___') ? a.frage.replace('___', loesung) : ganz, { lektion: a.lektion })} /> : null}
        </p>
      )}
      {a.art === 'diktat' && <p className="deutsch">{a.de}</p>}
      {a.warum && u.art !== 'richtig' && <p className="warum">{a.warum}</p>}
      <div className="reihe">
        <Knopf art="haupt" onClick={weiter}>Weiter</Knopf>
        {u.art === 'falsch' && (a.art === 'tippen' || a.art === 'ordnen') && u.antwort && <Knopf art="text" onClick={stimmtDoch}>Meine Antwort stimmt auch</Knopf>}
        {u.art === 'falsch' && a.art !== 'paare' && a.art !== 'sprechen' && a.art !== 'neu' && <Knopf art="text" onClick={() => (frageMerken(`Aufgabe: ${a.art === 'diktat' ? a.de : a.frage || (a.art === 'wahl' ? a.ton : '')}\nMeine Antwort: ${u.antwort || '(keine)'}\nRichtig wäre: ${ganz}\nErklär mir bitte, warum.`), melden('gut', 'Die Frage wartet unter „Lehrer“ auf dich.'))}>Für den Lehrer merken</Knopf>}
      </div>
    </>
  );
}
const LOB = ['Richtig', 'Genau', 'Stimmt', 'Gut gemacht', 'Sitzt'];

interface Teil<A extends Aufgabe['art']> {
  a: Extract<Aufgabe, { art: A }>;
  fertig: boolean;
  werten: (art: Urteil['art'], antwort: string, e?: Ergebnis) => void;
}

function Neu({ a: { wort: w, lektion }, weiter }: { a: Extract<Aufgabe, { art: 'neu' }>; weiter: () => void }) {
  const { selbstAbspielen } = useEinst();
  const { da } = useLaden(lektion, () => verzeichnis(lektion));
  const knopf = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selbstAbspielen) void hoerbar(w.en, { lektion });
    knopf.current?.querySelector('button')?.focus();
  }, []);
  const i = w.satz.toLowerCase().indexOf(w.en.toLowerCase());
  return (
    <div className="aufgabe neuwort">
      <p className="auftrag">Neues Wort</p>
      {w.bild && <span className="bild" aria-hidden="true">{w.bild}</span>}
      <h1 className="gross" lang="en">{w.en}</h1>
      {da?.ipa[w.en] && <p className="ipa" aria-hidden="true">[{da.ipa[w.en]}]</p>}
      <TonKnoepfe text={w.en} lektion={lektion} gross />
      <p className="bedeutung">{w.de}</p>
      <div className="beispiel">
        <p lang="en">{i < 0 ? w.satz : <>{w.satz.slice(0, i)}<mark>{w.satz.slice(i, i + w.en.length)}</mark>{w.satz.slice(i + w.en.length)}</>} <Nurbild symbol="ton" name="Satz anhören" onClick={() => void hoerbar(w.satz, { lektion })} /></p>
        <p className="deutsch">{w.satzDe}</p>
      </div>
      {w.tipp && <p className="tipp">{w.tipp}</p>}
      <div className="unten" ref={knopf}><Knopf art="haupt" onClick={weiter}>Weiter</Knopf></div>
    </div>
  );
}

function Wahl({ a, fertig, werten, urteil }: Teil<'wahl'> & { urteil: Urteil | null }) {
  const { selbstAbspielen } = useEinst();
  const nurHoeren = !a.frage;
  useEffect(() => {
    if (a.ton && (nurHoeren || selbstAbspielen)) void hoerbar(a.ton, { lektion: a.lektion });
  }, []);
  const waehlen = (i: number) => werten(i === a.richtig ? 'richtig' : 'falsch', a.optionen[i]!);
  useEffect(() => {
    const t = (e: KeyboardEvent) => {
      const i = Number(e.key) - 1;
      if (!fertig && i >= 0 && i < a.optionen.length && !e.ctrlKey && !e.metaKey && !e.altKey) waehlen(i);
    };
    addEventListener('keydown', t);
    return () => removeEventListener('keydown', t);
  });
  return (
    <div className="aufgabe">
      <p className="auftrag">{a.auftrag}</p>
      {nurHoeren ? <TonKnoepfe text={a.ton!} lektion={a.lektion} gross /> : <h1 className={a.frage.length > 40 ? 'frage' : 'gross'} lang={a.sprache === 'de' || a.ton || a.frage.includes('___') ? 'en' : 'de'}>{a.frage}{a.ton && <Nurbild symbol="ton" name="Anhören" onClick={() => void hoerbar(a.ton!, { lektion: a.lektion })} />}</h1>}
      <div className="optionen" lang={a.sprache}>
        {a.optionen.map((o, i) => (
          <button key={i} type="button" disabled={fertig} className={`option ${fertig ? (i === a.richtig ? 'ja' : urteil?.antwort === o ? 'nein' : 'aus') : ''}`} onClick={() => waehlen(i)}><kbd>{i + 1}</kbd><span>{o}</span></button>
        ))}
      </div>
    </div>
  );
}

const EINGABE = { autoComplete: 'off', autoCorrect: 'off', autoCapitalize: 'off', spellCheck: false } as const;

function Tippen({ a, fertig, werten }: Teil<'tippen'>) {
  const [t, setT] = useState('');
  const [hilfe, setHilfe] = useState(false);
  const feld = useRef<HTMLInputElement>(null);
  useEffect(() => {
    feld.current?.focus();
    if (a.ton) void hoerbar(a.ton, { lektion: a.lektion });
  }, []);
  const abgeben = (antwort: string) => {
    const e = a.sprache === 'de' ? pruefenDeutsch(antwort, a.loesungen) : pruefen(antwort, a.loesungen, BEKANNT, a.verboten);
    werten(antwort.trim() ? e.urteil : 'falsch', antwort.trim(), e);
  };
  const [vor, nach] = a.luecke ? a.frage.split('___') : [];
  const eingabe = <input ref={feld} className={a.luecke ? 'luecke' : 'zeile'} style={a.luecke ? { width: `${Math.max(5, t.length + 1, Math.min(14, a.loesungen[0]!.length + 1))}ch` } : undefined} lang={a.sprache} aria-label={a.luecke ? 'Fehlendes Wort' : 'Deine Antwort'} value={t} readOnly={fertig} onChange={(e) => setT(e.target.value)} enterKeyHint="done" {...EINGABE} />;
  const satz = a.verboten !== undefined;
  return (
    <form className="aufgabe" onSubmit={(e) => (e.preventDefault(), !fertig && t.trim() && abgeben(t))}>
      <p className="auftrag">{a.auftrag}</p>
      {a.luecke ? <p className="frage" lang="en">{vor}{eingabe}{nach}</p> : <h1 className={a.frage.length > 28 ? 'frage' : 'gross'} lang={satz ? 'en' : 'de'}>{a.frage}</h1>}
      {!a.luecke && eingabe}
      {a.hilfe && (a.luecke || hilfe ? <p className="hilfe">{a.hilfe}</p> : <Knopf art="text" onClick={() => (setHilfe(true), feld.current?.focus())}>Hinweis zeigen</Knopf>)}
      {!fertig && <div className="unten"><Knopf art="haupt" type="submit" disabled={!t.trim()}>Prüfen</Knopf><Knopf art="text" onClick={() => abgeben('')}>Weiß ich nicht</Knopf></div>}
    </form>
  );
}

function Ordnen({ a, fertig, werten }: Teil<'ordnen'>) {
  const [gelegt, setGelegt] = useState<number[]>([]);
  const satz = gelegt.map((i) => a.teile[i]).join(' ');
  return (
    <div className="aufgabe">
      <p className="auftrag">{a.auftrag}</p>
      <h1 className="frage">{a.frage}</h1>
      <div className="bauplatz" lang="en" aria-label="Dein Satz" role="group">
        {gelegt.map((i) => <button key={i} type="button" className="baustein" disabled={fertig} onClick={() => setGelegt(gelegt.filter((x) => x !== i))}>{a.teile[i]}</button>)}
      </div>
      <div className="vorrat" lang="en" role="group" aria-label="Bausteine">
        {a.teile.map((t, i) => <button key={i} type="button" className="baustein" disabled={fertig || gelegt.includes(i)} onClick={() => setGelegt([...gelegt, i])}>{t}</button>)}
      </div>
      {!fertig && <div className="unten"><Knopf art="haupt" disabled={!gelegt.length} onClick={() => { const e = pruefen(satz, a.loesungen); werten(e.urteil === 'falsch' ? 'falsch' : 'richtig', satz, e); }}>Prüfen</Knopf><Knopf art="text" onClick={() => werten('falsch', '', pruefen('', a.loesungen))}>Weiß ich nicht</Knopf></div>}
    </div>
  );
}

function Diktat({ a, fertig, werten }: Teil<'diktat'>) {
  const [t, setT] = useState('');
  const feld = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void hoerbar(a.text, { lektion: a.lektion });
    feld.current?.focus();
  }, []);
  const abgeben = (x: string) => {
    const e = pruefen(x, [a.text], BEKANNT);
    werten(x.trim() ? e.urteil : 'falsch', x.trim(), e);
  };
  return (
    <form className="aufgabe" onSubmit={(e) => (e.preventDefault(), !fertig && t.trim() && abgeben(t))}>
      <p className="auftrag">Schreib auf, was du hörst.</p>
      <TonKnoepfe text={a.text} lektion={a.lektion} gross />
      <input ref={feld} className="zeile" lang="en" aria-label="Was du hörst" value={t} readOnly={fertig} onChange={(e) => setT(e.target.value)} enterKeyHint="done" {...EINGABE} />
      {!fertig && <div className="unten"><Knopf art="haupt" type="submit" disabled={!t.trim()}>Prüfen</Knopf><Knopf art="text" onClick={() => abgeben('')}>Weiß ich nicht</Knopf></div>}
    </form>
  );
}

function Sprechen({ a, fertig, werten, stumm }: Teil<'sprechen'> & { stumm: () => void }) {
  const [da, setDa] = useState<number | null | undefined>(undefined);
  return (
    <div className="aufgabe">
      <p className="auftrag">Sprich den Satz nach.</p>
      <SprechFeld text={a.text} de={a.de} lektion={a.lektion} beiErgebnis={(e) => setDa(e.anteil)} />
      {!fertig && (
        <div className="unten">
          {da === undefined ? <Knopf art="text" onClick={stumm}>Kann gerade nicht sprechen</Knopf>
            : da === null ? <><Knopf art="haupt" onClick={() => werten('richtig', a.text)}>Klang gut</Knopf><Knopf onClick={() => werten('falsch', '')}>Muss ich noch üben</Knopf></>
            : da >= 0.7 ? <Knopf art="haupt" onClick={() => werten('richtig', a.text)}>Weiter</Knopf>
            : <Knopf onClick={() => werten('falsch', '')}>Später noch einmal</Knopf>}
        </div>
      )}
    </div>
  );
}

function Paare({ a, fertig, werten }: Teil<'paare'>) {
  const [links, rechts] = useMemo(() => [mischen(a.paare), mischen(a.paare)], [a]);
  const [wahl, setWahl] = useState<{ seite: 'en' | 'de'; wert: string } | null>(null);
  const [weg, setWeg] = useState<string[]>([]);
  const [daneben, setDaneben] = useState<string | null>(null);
  const fehler = useRef(0);
  const druecken = (seite: 'en' | 'de', p: { en: string; de: string }) => {
    if (seite === 'en') void hoerbar(p.en, { lektion: a.lektion });
    if (!wahl || wahl.seite === seite) return setWahl({ seite, wert: p.en });
    setWahl(null);
    if (wahl.wert === p.en) {
      const neu = [...weg, p.en];
      setWeg(neu);
      if (neu.length === a.paare.length) werten(fehler.current > 1 ? 'falsch' : 'richtig', '');
    } else {
      fehler.current++;
      setDaneben(`${seite}${p.en}`);
      ruetteln(40);
      setTimeout(() => setDaneben(null), 450);
    }
  };
  const knopf = (seite: 'en' | 'de', p: { en: string; de: string }) => (
    <button key={p.en} type="button" lang={seite} disabled={fertig || weg.includes(p.en)} aria-pressed={wahl?.seite === seite && wahl.wert === p.en} className={`option ${daneben === `${seite}${p.en}` ? 'nein' : ''}`} onClick={() => druecken(seite, p)}><span>{p[seite]}</span></button>
  );
  return (
    <div className="aufgabe">
      <p className="auftrag">Was gehört zusammen?</p>
      <div className="paare"><div>{links.map((p) => knopf('en', p))}</div><div>{rechts.map((p) => knopf('de', p))}</div></div>
    </div>
  );
}

/** Ergebnisseite nach einer Runde */
export function Ergebnisseite({ r, titel, text, children }: { r: RundenErgebnis; titel: string; text?: string; children: ReactNode }) {
  const lang = r.falsch.filter((a) => a.art !== 'paare' && a.art !== 'neu');
  return (
    <div className="ergebnis">
      <p className="tafel-zahl"><strong>{r.richtig}</strong> von {r.gesamt}</p>
      <h1 tabIndex={-1} ref={(e) => e?.focus()}>{titel}</h1>
      <p>{text ?? (r.gesamt === 0 ? '' : r.richtig === r.gesamt ? 'Alles auf Anhieb richtig.' : 'So viele Antworten saßen beim ersten Mal. Den Rest wiederholst du später, das plant die App für dich ein.')}</p>
      <p className="klein">{r.punkte} Punkte</p>
      {lang.length > 0 && (
        <details><summary>Das übst du noch</summary>
          <ul className="fehlerliste">{lang.map((a) => <li key={a.id}>{a.art === 'wahl' ? <><span lang={a.sprache}>{a.frage.includes('___') ? a.frage.replace('___', a.optionen[a.richtig]!) : `${a.frage || a.ton}: ${a.optionen[a.richtig]}`}</span></> : a.art === 'tippen' ? <span lang="en">{a.luecke ? a.frage.replace('___', a.loesungen[0]!) : a.loesungen[0]}</span> : a.art === 'ordnen' ? <span lang="en">{a.loesungen[0]}</span> : a.art === 'diktat' || a.art === 'sprechen' ? <span lang="en">{a.text}</span> : null}{a.warum && <small>{a.warum}</small>}</li>)}</ul>
        </details>
      )}
      <div className="reihe">{children}</div>
    </div>
  );
}
