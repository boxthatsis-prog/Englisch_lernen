import { useEffect, useRef, useState } from 'react';
import { STUFEN } from '../../kern/inhalt.ts';
import { STUFEN_NAMEN } from '../../kern/kurs.ts';
import type { Standtest } from '../../kern/stand.ts';
import { Abgleichwege } from '../teile/Abgleich.tsx';
import { gehe, Knopf, linie, Marke } from '../teile/teile.tsx';
import { standAendern, useStand } from '../zustand.ts';
import { einstiegText, Ergebnis, Standtestlauf } from './Standtest.tsx';

/* Erster Start: Ziel und Zeit, dann Standtest oder eigener Startpunkt */

const ZIELE = ['Beruf', 'Reisen', 'Filme und Serien', 'Familie und Freunde', 'Prüfung', 'Einfach so'];
export function Start({ nochmal }: { nochmal: boolean }) {
  const { profil } = useStand();
  const [seite, setSeite] = useState<'hallo' | 'holen' | 'ziel' | 'wo' | 'test' | 'selbst' | 'fertig'>(nochmal ? 'wo' : 'hallo');
  const [name, setName] = useState(profil.name);
  const [ziele, setZiele] = useState<string[]>([]);
  const [beruf, setBeruf] = useState(profil.beruf);
  const [minuten, setMinuten] = useState(profil.minuten);
  const [test, setTest] = useState<Standtest | null>(null);
  const kopf = useRef<HTMLHeadingElement>(null);
  useEffect(() => void kopf.current?.focus(), [seite]);
  const los = (start: string) => {
    standAendern((s) => ({ ...s, profil: { ...s.profil, name: name.trim(), ziel: ziele.join(', ') || s.profil.ziel, beruf: beruf.trim(), minuten, start, eingestuft: Date.now(), geaendert: Date.now() } }));
    gehe('heute');
  };
  const h = (t: string) => <h1 ref={kopf} tabIndex={-1}>{t}</h1>;
  return (
    <main className="start" style={linie(test?.einstieg ?? 'a1')}>
      {seite === 'hallo' && (
        <>
          <div className="netz" aria-hidden="true">{STUFEN.map((s) => <i key={s} style={linie(s)} />)}</div>
          {h('Einmal Englisch, von Null bis Business.')}
          <p className="gross-text">60 Lektionen führen dich vom ersten „Hello“ bis zur Verhandlung. In jeder lernst du Wörter, hörst zu, liest, sprichst und schreibst.</p>
          <label className="feld"><span>Wie heißt du? (freiwillig)</span><input value={name} maxLength={40} autoComplete="given-name" onChange={(e) => setName(e.target.value)} /></label>
          <div className="reihe"><Knopf art="haupt" onClick={() => setSeite('ziel')}>Los geht’s</Knopf><Knopf art="text" onClick={() => setSeite('holen')}>Ich lerne schon auf einem anderen Gerät</Knopf></div>
        </>
      )}
      {seite === 'holen' && (
        <>
          {h('Hol deinen Lernstand')}
          <Abgleichwege />
          <Knopf onClick={() => setSeite('hallo')}>Zurück</Knopf>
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
          <p className="gross-text">Kennst du die Grundlagen schon ein wenig? Dann zeigt dir der Standtest, wo du stehst und welche Lektion passt.</p>
          <div className="wahlkarten">
            <button type="button" onClick={() => setSeite('test')}><strong>Standtest machen</strong><span>Grammatik, Hören, Lesen und Schreiben, meist 15 bis 50 Antworten. Schluss ist, sobald deine Grenze gefunden ist.</span></button>
            <button type="button" onClick={() => los('a1-01')}><strong>Ganz von vorn</strong><span>Mit A1, Lektion 1. Den Standtest kannst du jederzeit nachholen.</span></button>
            <button type="button" onClick={() => setSeite('selbst')}><strong>Selbst auswählen</strong><span>Du kennst dein Niveau schon.</span></button>
          </div>
          {nochmal && <Knopf art="text" onClick={() => gehe('heute')}>Abbrechen</Knopf>}
        </>
      )}
      {seite === 'test' && <Standtestlauf fertig={(t) => (setTest(t), setSeite('fertig'))} zu={() => setSeite('wo')} />}
      {seite === 'fertig' && test && (
        <>
          {h('Geschafft!')}
          <Ergebnis t={test} />
          <h2>Dein Einstieg</h2>
          <p className="gross-text">{einstiegText(test.einstieg)}</p>
          <p>Alle anderen Lektionen stehen dir trotzdem offen, und du kannst jederzeit wechseln.</p>
          <div className="reihe"><Knopf art="haupt" onClick={() => los(test.einstieg)}>Hier einsteigen</Knopf><Knopf onClick={() => setSeite('selbst')}>Andere Lektion wählen</Knopf></div>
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
