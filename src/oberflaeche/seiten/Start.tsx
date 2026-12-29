import { useEffect, useRef, useState } from 'react';
import { antworten, beginnen, empfehlung, type Einstufung } from '../../kern/einstufung.ts';
import { STUFEN, type EinstufungsFrage, type StufeId } from '../../kern/inhalt.ts';
import { STUFEN_NAMEN, stufeVon } from '../../kern/kurs.ts';
import { einstufungHolen, PLAN } from '../inhalte.ts';
import { gehe, Knopf, Laden, linie, Marke, useLaden } from '../teile/teile.tsx';
import { fehlerMelden, standAendern, useStand } from '../zustand.ts';

/* Erster Start: Ziel und Zeit, dann Einstufung oder eigener Startpunkt */

const ZIELE = ['Beruf', 'Reisen', 'Filme und Serien', 'Familie und Freunde', 'Prüfung', 'Einfach so'];
export function Start({ nochmal }: { nochmal: boolean }) {
  const { profil } = useStand();
  const [seite, setSeite] = useState<'hallo' | 'ziel' | 'wo' | 'test' | 'selbst' | 'fertig'>(nochmal ? 'wo' : 'hallo');
  const [name, setName] = useState(profil.name);
  const [ziele, setZiele] = useState<string[]>([]);
  const [beruf, setBeruf] = useState(profil.beruf);
  const [minuten, setMinuten] = useState(profil.minuten);
  const [vorschlag, setVorschlag] = useState('');
  const kopf = useRef<HTMLHeadingElement>(null);
  useEffect(() => void kopf.current?.focus(), [seite]);
  const los = (start: string, eingestuft = 0) => {
    standAendern((s) => ({ ...s, profil: { ...s.profil, name: name.trim(), ziel: ziele.join(', ') || s.profil.ziel, beruf: beruf.trim(), minuten, start, eingestuft: eingestuft || s.profil.eingestuft, geaendert: Date.now() } }));
    gehe('heute');
  };
  const h = (t: string) => <h1 ref={kopf} tabIndex={-1}>{t}</h1>;
  return (
    <main className="start" style={linie(vorschlag || 'a1')}>
      {seite === 'hallo' && (
        <>
          <div className="netz" aria-hidden="true">{STUFEN.map((s) => <i key={s} style={linie(s)} />)}</div>
          {h('Einmal Englisch, von Null bis Business.')}
          <p className="gross-text">60 Lektionen führen dich vom ersten „Hello“ bis zur Verhandlung. In jeder lernst du Wörter, hörst zu, liest, sprichst und schreibst.</p>
          <label className="feld"><span>Wie heißt du? (freiwillig)</span><input value={name} maxLength={40} autoComplete="given-name" onChange={(e) => setName(e.target.value)} /></label>
          <Knopf art="haupt" onClick={() => setSeite('ziel')}>Los geht’s</Knopf>
        </>
      )}
      {seite === 'ziel' && (
        <>
          {h('Wofür brauchst du Englisch?')}
          <div className="chips" role="group" aria-label="Ziele">{ZIELE.map((z) => <button key={z} type="button" className="chip" aria-pressed={ziele.includes(z)} onClick={() => setZiele(ziele.includes(z) ? ziele.filter((x) => x !== z) : [...ziele, z])}>{z}</button>)}</div>
          <label className="feld"><span>Beruf oder Hobbys, damit die Beispiele des KI-Lehrers zu dir passen (freiwillig)</span><input value={beruf} maxLength={120} placeholder="zum Beispiel Elektriker, Angeln, zwei Kinder" onChange={(e) => setBeruf(e.target.value)} /></label>
          <fieldset className="feld"><legend>Wie viel Zeit hast du an einem normalen Tag?</legend>
            <div className="chips">{[5, 10, 15, 20, 30, 45].map((m) => <button key={m} type="button" className="chip" aria-pressed={minuten === m} onClick={() => setMinuten(m)}>{m} Minuten</button>)}</div>
          </fieldset>
          <p className="klein">Lieber jeden Tag kurz als einmal in der Woche lang: Über mehrere Tage verteiltes Lernen gehört zu den am besten belegten Lernmethoden (Dunlosky u. a., 2013).</p>
          <Knopf art="haupt" onClick={() => setSeite('wo')}>Weiter</Knopf>
        </>
      )}
      {seite === 'wo' && (
        <>
          {h('Wo steigst du ein?')}
          <p className="gross-text">Kennst du die Grundlagen schon ein wenig? Dann findet die Einstufung die passende Haltestelle.</p>
          <div className="wahlkarten">
            <button type="button" onClick={() => setSeite('test')}><strong>Einstufung machen</strong><span>Höchstens 40 kurze Fragen. Schluss ist, sobald dein Niveau feststeht. Raten ist nicht nötig.</span></button>
            <button type="button" onClick={() => los('a1-01')}><strong>Ganz von vorn</strong><span>Mit A1, Lektion 1. Tests lassen sich vorziehen, wenn dir etwas zu leicht ist.</span></button>
            <button type="button" onClick={() => setSeite('selbst')}><strong>Selbst auswählen</strong><span>Du kennst dein Niveau schon.</span></button>
          </div>
          {nochmal && <Knopf art="text" onClick={() => gehe('heute')}>Abbrechen</Knopf>}
        </>
      )}
      {seite === 'test' && <Test fertig={(l) => (setVorschlag(l), setSeite('fertig'))} />}
      {seite === 'fertig' && (
        <>
          <Marke stufe={stufeVon(vorschlag)} />
          {h(`Dein Einstieg: ${STUFEN_NAMEN[stufeVon(vorschlag)].kurz}, Lektion ${Number(vorschlag.slice(3))}`)}
          <p className="gross-text">„{PLAN.lektionen.find((l) => l.id === vorschlag)?.titel}“: {PLAN.lektionen.find((l) => l.id === vorschlag)?.thema}.</p>
          <p>Das ist ein Vorschlag aus wenigen Fragen, kein geprüftes Zeugnis. Alle anderen Lektionen stehen dir trotzdem offen, und du kannst jederzeit wechseln.</p>
          <div className="reihe"><Knopf art="haupt" onClick={() => los(vorschlag, Date.now())}>Hier einsteigen</Knopf><Knopf onClick={() => setSeite('selbst')}>Andere Lektion wählen</Knopf></div>
        </>
      )}
      {seite === 'selbst' && (
        <>
          {h('Such dir deinen Einstieg aus')}
          <div className="wahlkarten">{STUFEN.map((s) => <button key={s} type="button" style={linie(s)} className="mit-linie" onClick={() => los(`${s}-01`)}><strong><Marke stufe={s} /> {STUFEN_NAMEN[s].name}</strong><span>{STUFEN_NAMEN[s].kann}</span></button>)}</div>
          <Knopf art="text" onClick={() => setSeite('wo')}>Zurück</Knopf>
        </>
      )}
    </main>
  );
}

function Test({ fertig }: { fertig: (lektion: string) => void }) {
  const { da: fragen, fehler } = useLaden('einstufung', einstufungHolen);
  const [e, setE] = useState<Einstufung | null>(null);
  const [zahl, setZahl] = useState(0);
  useEffect(() => {
    if (fragen && !e) setE(beginnen(fragen));
    if (fehler) fehlerMelden(new Error(fehler));
  }, [fragen, fehler]);
  if (!e || !fragen) return <Laden />;
  const f: EinstufungsFrage | undefined = e.offen[0];
  if (!f) return null;
  const weiter = (war: boolean) => {
    const n = antworten(e, war, fragen as Record<StufeId, EinstufungsFrage[]>);
    setZahl(zahl + 1);
    if (n.fertig) fertig(empfehlung(n));
    else setE(n);
  };
  return (
    <div style={linie(e.stufe)}>
      <p className="klein">Frage {zahl + 1} · Bereich {STUFEN_NAMEN[e.stufe].kurz}</p>
      <h1 className="frage" lang="en">{f.frage}</h1>
      <div className="optionen" lang="en">{f.optionen.map((o, i) => <button key={`${zahl}${i}`} type="button" className="option" onClick={() => weiter(i === f.richtig)}><span>{o}</span></button>)}</div>
      <Knopf art="text" onClick={() => weiter(false)}>Weiß ich nicht</Knopf>
    </div>
  );
}
