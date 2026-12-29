import { useState } from 'react';
import { Gespraech } from '../teile/Gespraech.tsx';
import { KiTor } from '../teile/KiTor.tsx';
import { gehe, Knopf, Kopf, TonKnoepfe } from '../teile/teile.tsx';
import { aufnehmen, type Aufnahme } from '../mikrofon.ts';
import { eigenes } from '../ton.ts';
import { buchen, fehlerMelden } from '../zustand.ts';
import { abschliessen, Danach, type SchrittArt } from './Lektion.tsx';

export function SprechSchritt({ l, id }: SchrittArt) {
  const s = l.sprechen;
  const [an, setAn] = useState(false);
  const [fertig, setFertig] = useState(false);
  return (
    <div className="seite">
      <Kopf titel="Sprechen" zurueck={`lektion/${id}`} klein={l.titel} />
      <p className="ort">{s.situation} {s.deineRolle}</p>
      {!an && (
        <>
          <h2>Diese Sätze helfen dir</h2>
          <ul className="beispiele">{s.redemittel.map((r) => <li key={r.en}><p lang="en">{r.en}</p><p className="deutsch">{r.de}</p><TonKnoepfe text={r.en} lektion={id} /></li>)}</ul>
          <Knopf art="haupt" onClick={() => setAn(true)}>Rollenspiel beginnen</Knopf>
        </>
      )}
      {an && (
        <KiTor ohne={<Ohne l={l} id={id} />}>
          <Gespraech was={{ art: 'rollenspiel', l, id }} beiEnde={() => (abschliessen(id, 'sprechen'), setFertig(true))} />
          {fertig && <div className="reihe"><Danach id={id} schritt="sprechen" /></div>}
        </KiTor>
      )}
    </div>
  );
}

/** Üben ohne KI: Antworten laut sprechen, aufnehmen, selbst prüfen */
function Ohne({ l, id }: SchrittArt) {
  const s = l.sprechen;
  const [nr, setNr] = useState(0);
  const [auf, setAuf] = useState<Aufnahme | null>(null);
  const [ton, setTon] = useState<Float32Array | null>(null);
  const los = async () => {
    try {
      const a = await aufnehmen({ pause: 2500, hoechstens: 60_000 });
      setAuf(a);
      const t = await a.ende;
      setAuf(null);
      setTon(t);
      if (t) buchen({ aufgaben: 1, richtig: 1, gesprochen: 1, punkte: 8 });
    } catch (f) {
      setAuf(null);
      fehlerMelden(f);
    }
  };
  if (nr >= s.aufgaben.length) return <><h2>Geschafft</h2><p>Sag das Gespräch zum Schluss noch einmal ganz ohne Hilfe auf.</p><div className="reihe"><Danach id={id} schritt="sprechen" /></div></>;
  return (
    <>
      <h2>Oder ohne KI üben</h2>
      <p>Dein Gegenüber sagt: <strong lang="en">{s.start}</strong> <TonKnoepfe text={s.start} lektion={id} /></p>
      <p className="gross-text">{nr + 1}. {s.aufgaben[nr]}</p>
      <div className="reihe">
        {auf ? <Knopf art="haupt" symbol="stopp" onClick={() => auf.fertig()}>Aufnahme beenden</Knopf> : <Knopf symbol="mikro" onClick={() => void los()}>{ton ? 'Noch einmal aufnehmen' : 'Aufnehmen'}</Knopf>}
        {ton && !auf && <Knopf symbol="ohr" onClick={() => void eigenes(ton)}>Anhören</Knopf>}
        <Knopf art={ton ? 'haupt' : 'neben'} hinten="weiter" onClick={() => { setTon(null); if (nr === s.aufgaben.length - 1) abschliessen(id, 'sprechen'); setNr(nr + 1); }}>{nr === s.aufgaben.length - 1 ? 'Fertig' : 'Nächste Aufgabe'}</Knopf>
      </div>
      <p className="klein">Vergleich deine Aufnahme mit den Sätzen oben. Ohne KI kann die App dein freies Sprechen nicht beurteilen.</p>
      <Knopf art="text" onClick={() => gehe(`lektion/${id}`)}>Zur Lektion</Knopf>
    </>
  );
}
