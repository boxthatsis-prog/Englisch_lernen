import { useEffect, useRef, useState } from 'react';
import type { Programm } from '../../bruecke.ts';
import { AUFTRAEGE } from '../../kern/lehrer.ts';
import { oeffnen, pc } from '../geraet.ts';
import { anrufen, auflegen, PROGRAMME, terminalBeenden, terminalEinhaengen, terminalNeuStarten, terminalSagen, terminalStarten, useTerminals, wahlFuer, wahlText } from '../terminals.ts';
import { melden, useEinst, versuchen, zeitZaehlen } from '../zustand.ts';
import { ModellFelder, ModellWahl } from './ModellWahl.tsx';
import { Knopf, Laden, useLaden } from './teile.tsx';

/** Unterricht mit dem eigenen Abo: Claude Code oder Codex läuft unverändert in diesem Fenster. */
export function Unterricht({ id }: { id: Programm }) {
  const { name, ki, seite, abo } = PROGRAMME[id];
  const { da: info } = useLaden('info', () => pc!.info());
  const t = useTerminals();
  const e = useEinst().ki;
  const [neu, setNeu] = useState(false);
  const ziel = useRef<HTMLDivElement>(null);
  const laeuft = t[id] === 'laeuft';
  useEffect(() => (t[id] !== 'aus' && ziel.current ? terminalEinhaengen(id, ziel.current) : undefined), [id, t[id], !!info]);
  useEffect(() => (laeuft ? zeitZaehlen() : undefined), [laeuft]);
  // Gilt die Auswahl noch, mit der das Programm gestartet ist?
  useEffect(() => {
    let gilt = true;
    void wahlFuer(id).then((w) => gilt && setNeu(laeuft && t.gestartetMit[id] !== wahlText(w)));
    return () => {
      gilt = false;
    };
  }, [e, id, laeuft, t.gestartetMit]);
  if (!info) return <Laden />;
  if (!info.programme[id])
    return (
      <section className="kasten">
        <h2>{name} ist noch nicht installiert</h2>
        <p>{name} ist das eigene Programm von {id === 'claude' ? 'Anthropic' : 'OpenAI'}. Es läuft mit deinem {abo}, einen API-Schlüssel brauchst du dafür nicht. Installier es einmal, dann unterrichtet es dich hier im Fenster.</p>
        <div className="reihe"><Knopf art="haupt" onClick={() => oeffnen(seite)}>Anleitung öffnen</Knopf></div>
        <p className="klein">Danach dieses Programm neu starten.</p>
      </section>
    );
  const auftrag = async (text: string) => {
    if (!laeuft) await terminalStarten(id);
    if (!(await terminalSagen(id, text))) melden('hinweis', `${name} nimmt den Auftrag gerade nicht an. Schau ins Fenster: Vielleicht wartet dort eine Frage oder die Anmeldung.`);
  };
  const anruf = t.anruf?.id === id ? t.anruf : null;
  return (
    <div className="unterricht">
      {t[id] === 'aus' ? (
        <section className="kasten">
          <h2>Unterricht mit deinem {id === 'claude' ? 'Claude' : 'ChatGPT'}-Abo</h2>
          <p>{name} startet in deinem Lernordner und kennt dort deinen Lernstand und die aktuelle Lektion. Beim ersten Mal meldest du dich im Fenster mit deinem Konto an. Neue Wörter und Fehler übernimmt die App danach von selbst.</p>
          <ModellFelder stelle={id} />
          <div className="reihe"><Knopf art="haupt" onClick={() => void versuchen(() => terminalStarten(id))}>{name} starten</Knopf><Knopf symbol="telefon" onClick={() => void versuchen(() => anrufen(id))}>{ki} anrufen</Knopf></div>
          <p className="klein">Beim Anruf sprichst du live mit {ki}, wie am Telefon. Mikrofon und Stimme kommen dabei von {name}.</p>
        </section>
      ) : (
        <>
          <div className="gespraech-kopf">
            <ModellWahl stelle={id} />
            {neu && <Knopf art="haupt" onClick={() => terminalNeuStarten(id)}>Neu starten mit dieser Auswahl</Knopf>}
            {anruf ? <Knopf art="gefahr" symbol="telefon" onClick={() => void versuchen(auflegen)}>{anruf.phase === 'an' ? 'Auflegen' : 'Ruft an …'}</Knopf> : <Knopf symbol="telefon" disabled={!!t.anruf} onClick={() => void versuchen(() => anrufen(id))}>{ki} anrufen</Knopf>}
            {laeuft ? <Knopf art="text" onClick={() => terminalBeenden(id)}>Beenden</Knopf> : <Knopf art="haupt" onClick={() => void versuchen(() => terminalStarten(id))}>Wieder starten</Knopf>}
          </div>
          <div className="chips" role="group" aria-label="Aufträge">{AUFTRAEGE.map((a) => <button key={a.name} type="button" className="chip" title={a.text} onClick={() => void versuchen(() => auftrag(a.text))}>{a.name}</button>)}</div>
          <div className="terminal" ref={ziel} role="region" aria-label={`${name} im Fenster`} />
          <p className="klein">Unterlagen und Verlauf liegen im Lernordner. <button type="button" className="link" onClick={() => void versuchen(() => pc!.lernordnerZeigen())}>Ordner öffnen</button></p>
        </>
      )}
    </div>
  );
}
