import { useEffect, useRef, useState } from 'react';
import { jsonLesen, korrekturSchema, systemKorrektur, type Korrektur } from '../../kern/lehrer.ts';
import { fehlerMerken } from '../../kern/lernen.ts';
import type { Lektion } from '../../kern/inhalt.ts';
import { fragen } from '../ki.ts';
import { ablegen, holen } from '../speicher.ts';
import { KiTor } from '../teile/KiTor.tsx';
import { ModellWahl } from '../teile/ModellWahl.tsx';
import { Knopf, Kopf, Laden } from '../teile/teile.tsx';
import { Symbol } from '../teile/symbole.tsx';
import { buchen, fehlerMelden, lesen, standAendern, useEinst, zeitZaehlen } from '../zustand.ts';
import { abschliessen, Danach, type SchrittArt } from './Lektion.tsx';

const zaehlen = (t: string): number => t.trim().split(/\s+/).filter(Boolean).length;

export function SchreibSchritt({ l, id }: SchrittArt) {
  const a = l.schreiben;
  const { ki } = useEinst();
  const [text, setText] = useState('');
  const [seite, setSeite] = useState<'schreiben' | 'ki' | 'selbst'>('schreiben');
  const uhr = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    void holen<string>(`entwurf:${id}`).then((t) => t && setText((x) => x || t), () => undefined);
    return zeitZaehlen();
  }, []);
  const n = zaehlen(text);
  const tippen = (t: string) => {
    setText(t);
    clearTimeout(uhr.current);
    uhr.current = setTimeout(() => void ablegen(`entwurf:${id}`, t).catch(() => undefined), 500);
  };
  const fertig = (rueckmeldung: string) => {
    buchen({ aufgaben: 1, richtig: 1, geschrieben: n, punkte: 20 });
    abschliessen(id, 'schreiben');
    standAendern((s) => ({ ...s, texte: { ...s.texte, [`${id}/${Date.now()}`]: { lektion: id, auftrag: a.auftrag, text, rueckmeldung, zeit: Date.now() } } }));
  };
  return (
    <div className="seite text">
      <Kopf titel="Schreiben" zurueck={`lektion/${id}`} klein={l.titel} />
      <p className="gross-text">{a.auftrag}</p>
      <ul className="punkte">{a.punkte.map((p) => <li key={p}>{p}</li>)}</ul>
      {seite === 'schreiben' ? (
        <>
          <textarea className="schreibfeld" lang="en" rows={10} value={text} spellCheck={false} aria-label="Dein Text" placeholder="Start writing here" onChange={(e) => tippen(e.target.value)} />
          <p className="klein zahl">{n} {n === 1 ? 'Wort' : 'Wörter'}, Ziel sind etwa {a.woerter}</p>
          {/* Vor der Einrichtung steht die Auswahl dort, danach hier: Modell und Denkaufwand gehören vor die erste Anfrage. */}
          {ki.erlaubt.includes(ki.anbieter) && <div className="reihe"><ModellWahl /></div>}
          <div className="reihe"><Knopf art="haupt" disabled={n < 5} onClick={() => setSeite('ki')}>Vom Lehrer korrigieren lassen</Knopf><Knopf disabled={n < 5} onClick={() => setSeite('selbst')}>Mit Mustertext vergleichen</Knopf></div>
        </>
      ) : seite === 'ki' ? (
        <KiTor ohne={<Knopf onClick={() => setSeite('selbst')}>Ohne KI mit dem Mustertext vergleichen</Knopf>}>
          <Korrigieren text={text} l={l} lektion={id} beiFertig={fertig} />
          <div className="reihe"><Knopf onClick={() => setSeite('schreiben')}>Text überarbeiten</Knopf><Danach id={id} schritt="schreiben" /></div>
        </KiTor>
      ) : (
        <>
          <h2>Dein Text</h2><p className="textblock" lang="en">{text}</p>
          <h2>So könnte es klingen</h2><p className="textblock" lang="en">{a.muster}</p>
          <p>Geh die Punkte oben einzeln durch. Hast du alles gesagt? Welche Wendung aus dem Mustertext möchtest du übernehmen?</p>
          <div className="reihe"><Knopf onClick={() => setSeite('schreiben')}>Text überarbeiten</Knopf><span onClick={() => fertig('')} className="reihe"><Danach id={id} schritt="schreiben" /></span></div>
        </>
      )}
    </div>
  );
}

/** Schickt den Text an die KI und zeigt die Korrektur. Auch unter „Lehrer“ für beliebige Texte. */
export function Korrigieren({ text, l, lektion, beiFertig }: { text: string; l?: Lektion; lektion: string; beiFertig?: (rueckmeldung: string) => void }) {
  const [k, setK] = useState<Korrektur | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const abbruch = useRef<AbortController | null>(null);
  const holenK = async () => {
    abbruch.current?.abort();
    const ich = (abbruch.current = new AbortController());
    setLaeuft(true);
    setK(null);
    try {
      const r = await fragen(systemKorrektur(lesen().stand, l), [{ rolle: 'nutzer', text }], { signal: ich.signal });
      if (r.ende === 'abgebrochen') return;
      const x = jsonLesen(r.text, korrekturSchema);
      if (!x) throw new Error('Die Korrektur kam in einer Form, die ich nicht lesen kann. Versuch es noch einmal.');
      setK(x);
      standAendern((s) => x.fehler.slice(0, 10).reduce((n, f) => fehlerMerken(n, { art: 'text', frage: f.falsch, antwort: f.falsch, richtig: f.richtig, warum: f.warum, lektion }), s));
      beiFertig?.(x.verbessert);
    } catch (f) {
      if (!ich.signal.aborted) fehlerMelden(f);
    } finally {
      if (abbruch.current === ich) setLaeuft(false);
    }
  };
  useEffect(() => {
    void holenK();
    return () => abbruch.current?.abort();
  }, []);
  const wieder = <div className="reihe"><ModellWahl /><Knopf disabled={laeuft} onClick={() => void holenK()}>Noch einmal korrigieren</Knopf></div>;
  if (laeuft) return <><Laden text="Der Lehrer liest deinen Text" /><Knopf onClick={() => abbruch.current?.abort()}>Abbrechen</Knopf></>;
  if (!k) return wieder;
  return (
    <div className="korrektur">
      <p className="gross-text">{k.gesamt}</p>
      {l && k.punkte.length === l.schreiben.punkte.length && <ul className="punkte">{l.schreiben.punkte.map((p, i) => <li key={p} className={k.punkte[i] ? 'fertig' : 'offen'}><Symbol name={k.punkte[i] ? 'haken' : 'kreuz'} />{p}<span className="unsichtbar">{k.punkte[i] ? ' (erfüllt)' : ' (fehlt noch)'}</span></li>)}</ul>}
      {k.gut.length > 0 && <><h2>Das ist gelungen</h2><ul>{k.gut.map((g) => <li key={g}>{g}</li>)}</ul></>}
      {k.fehler.length > 0 ? <><h2>Verbesserungen</h2>{k.fehler.map((f, i) => <div className="verbesserung" key={i}><p lang="en"><s>{f.falsch}</s> <strong>{f.richtig}</strong></p><p>{f.warum}</p></div>)}</> : <p>Keine Fehler gefunden.</p>}
      <h2>Dein Text, verbessert</h2><p className="textblock" lang="en">{k.verbessert}</p>
      {k.tipp && <p className="tipp"><strong>Als Nächstes:</strong> {k.tipp}</p>}
      <p className="klein">Auch eine KI übersieht manchmal etwas oder verbessert zu viel. Kommt dir etwas seltsam vor, frag unter „Lehrer“ nach.</p>
      {wieder}
    </div>
  );
}
