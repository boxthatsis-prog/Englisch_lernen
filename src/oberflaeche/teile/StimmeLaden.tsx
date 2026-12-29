import { useEffect, useState } from 'react';
import { bei, pc } from '../geraet.ts';
import { fehlerMelden } from '../zustand.ts';
import { Fenster, Knopf } from './teile.tsx';
import type { SpracheStand } from '../../bruecke.ts';

/** Lädt am PC die Spracherkennung oder die Vorlesestimme, erst nach einem Klick und mit Fortschritt */
export function StimmeLaden({ was, zu, danach }: { was: 'hoeren' | 'stimme'; zu: () => void; danach: () => void }) {
  const [s, setS] = useState<SpracheStand | null>(null);
  const [f, setF] = useState<{ text: string; anteil: number } | null>(null);
  useEffect(() => void pc!.spracheStand().then(setS, fehlerMelden), []);
  useEffect(() => bei('fortschritt', setF), []);
  const mb = s ? Math.round((was === 'hoeren' ? s.groesse : s.stimmeGroesse) / 1e6) : 0;
  const laden = async () => {
    setF({ text: 'Verbindung wird aufgebaut', anteil: 0 });
    try {
      await pc!.spracheLaden(was);
      danach();
    } catch (x) {
      setF(null);
      fehlerMelden(x);
    }
  };
  return (
    <Fenster titel={was === 'hoeren' ? 'Damit die App dich versteht' : 'Natürliche Stimme laden'} zu={() => (f && void pc!.spracheAbbrechen(), zu())}>
      <p>{was === 'hoeren' ? `Für das Sprechen im Gespräch lädt das Programm einmal eine Spracherkennung (${mb} MB, Parakeet von NVIDIA). Danach wandelt dein Computer selbst Sprache in Text um. Deine Stimme verlässt ihn nicht.` : `Das Programm lädt einmal eine Stimme (${mb} MB, Pocket TTS von Kyutai). Sie liest die Antworten der KI vor und rechnet auf deinem Computer.`}</p>
      {f ? <><div className="strecke" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(f.anteil * 100)} aria-label="Geladen"><i style={{ width: `${f.anteil * 100}%` }} /></div><p role="status" className="klein">{f.text}</p><Knopf onClick={() => void pc!.spracheAbbrechen()}>Abbrechen</Knopf></> : <div className="reihe"><Knopf art="haupt" disabled={!s} onClick={() => void laden()}>{mb} MB laden</Knopf><Knopf onClick={zu}>Jetzt nicht</Knopf></div>}
    </Fenster>
  );
}
