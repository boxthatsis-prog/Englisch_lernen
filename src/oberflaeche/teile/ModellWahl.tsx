import { useState } from 'react';
import { anbieterInfo, kostenSchaetzen, mitModell, modellBei, stelleVon } from '../../ki/anbieter.ts';
import { AUFWAND_NAMEN, stufenVon, wirksam } from '../../ki/aufwand.ts';
import type { AnbieterId, Aufwand, KiEinstellungen, KiModell, KiStelle } from '../../ki/typen.ts';
import { modellListe, VERFUEGBAR } from '../ki.ts';
import { kiEinstellen, useEinst } from '../zustand.ts';
import { Knopf, useLaden } from './teile.tsx';

/*
 * Modell und Denkaufwand, überall gleich: bei Fragen, Gespräch, Rollenspiel, Textkorrektur, Übungen, Claude Code und Codex.
 * Die Wahl gilt je Anbieter und bleibt gespeichert.
 */

const PROGRAMM: KiModell[] = [{ id: 'opus', name: 'Opus' }, { id: 'sonnet', name: 'Sonnet' }, { id: 'haiku', name: 'Haiku' }, { id: 'fable', name: 'Fable' }];
export function useModelle(s: KiStelle): { l: KiModell[]; laedt: boolean; fehler?: string } {
  const e = useEinst().ki;
  const { da, fehler } = useLaden(`${s}|${s in e.adressen ? e.adressen[s as AnbieterId] : ''}`, () => modellListe(s));
  const vorschlaege: KiModell[] = s === 'claude' ? PROGRAMM : s === 'codex' || s === 'chatgpt-abo' ? [] : anbieterInfo(s).vorschlaege;
  const l = [...vorschlaege.map((v) => ({ ...v, ...da?.find((x) => x.id === v.id), name: v.name ?? v.id })), ...(da ?? []).filter((x) => !vorschlaege.some((v) => v.id === x.id))];
  const gewaehlt = modellBei(e, s);
  return { l: gewaehlt && !l.some((x) => x.id === gewaehlt) ? [{ id: gewaehlt }, ...l] : l, laedt: !da && !fehler, ...(fehler ? { fehler } : {}) };
}
/** Was gerade gilt, als kurzer Text: „Claude Opus 5.6 · Mittel“ */
export function useWahltext(s: KiStelle): string {
  const e = useEinst().ki;
  const { l } = useModelle(s);
  const id = modellBei(e, s);
  const m = l.find((x) => x.id === id);
  const st = stufenVon(s, id, l);
  const a = wirksam(e.aufwand[s], st.stufen) ?? st.vorgabe;
  return [m?.name ?? (id || (s === 'claude' || s === 'codex' ? 'Eigene Einstellung' : 'Kein Modell')), a && AUFWAND_NAMEN[a]].filter(Boolean).join(' · ');
}

export function ModellFelder({ stelle: s }: { stelle: KiStelle }) {
  const e = useEinst().ki;
  const { l, laedt } = useModelle(s);
  const [frei, setFrei] = useState(false);
  const id = modellBei(e, s);
  const programm = s === 'claude' || s === 'codex';
  const st = stufenVon(s, id, l);
  const waehlen = (modell: string) => kiEinstellen(mitModell(e, s, modell) as Partial<KiEinstellungen>);
  const beispiel = programm || s === 'chatgpt-abo' ? null : kostenSchaetzen(id, 12_000, 4_000);
  return (
    <div className="modellfelder">
      <label className="feld"><span>Modell</span>
        {frei ? (
          <input autoFocus defaultValue={id} placeholder="Name des Modells" onBlur={(x) => (waehlen(x.target.value.trim()), setFrei(false))} onKeyDown={(x) => x.key === 'Enter' && x.currentTarget.blur()} />
        ) : (
          <select value={id} onChange={(x) => (x.target.value === '*' ? setFrei(true) : waehlen(x.target.value))}>
            {programm && <option value="">Wie im Programm eingestellt</option>}
            {!programm && !id && <option value="">Bitte wählen</option>}
            {l.map((m) => <option key={m.id} value={m.id}>{m.name ?? m.id}</option>)}
            <option value="*">{laedt ? 'Liste lädt …' : 'Anderes Modell eintragen …'}</option>
          </select>
        )}
      </label>
      <label className="feld"><span>Denkaufwand</span>
        <select value={wirksam(e.aufwand[s], st.stufen) ?? ''} disabled={!st.stufen.length} onChange={(x) => kiEinstellen({ aufwand: { ...e.aufwand, [s]: (x.target.value || undefined) as Aufwand } })}>
          <option value="">{st.stufen.length ? `Vorgabe${st.vorgabe ? ` (${AUFWAND_NAMEN[st.vorgabe]})` : ''}` : 'Bei diesem Modell nicht wählbar'}</option>
          {st.stufen.map((a) => <option key={a} value={a}>{AUFWAND_NAMEN[a]}</option>)}
        </select>
      </label>
      <p className="klein">
        Mehr Denkaufwand macht Antworten gründlicher, aber langsamer und teurer. Für Gespräche reicht meist „Niedrig“.
        {beispiel !== null && ` Ein Gespräch mit etwa zehn Antworten kostet mit diesem Modell grob ${(beispiel < 0.01 ? '<0,01' : beispiel.toFixed(2).replace('.', ','))} $ (gerechnet mit 12.000 Token hin und 4.000 zurück, Nachdenken kommt dazu).`}
      </p>
    </div>
  );
}

/** Knopf mit der aktuellen Wahl. Ein Druck klappt die Felder auf. */
export function ModellWahl({ stelle }: { stelle?: KiStelle }) {
  const e = useEinst().ki;
  const [offen, setOffen] = useState(false);
  const s = stelle ?? stelleVon(e);
  const text = useWahltext(s);
  return (
    <div className="modellwahl">
      <Knopf art="neben" className="schmal" aria-expanded={offen} onClick={() => setOffen(!offen)} title="Modell und Denkaufwand wählen">{text}</Knopf>
      {offen && (
        <div className="modellkasten">
          {!stelle && (
            <label className="feld"><span>Anbieter</span>
              <select value={e.anbieter} onChange={(x) => kiEinstellen({ anbieter: x.target.value as AnbieterId })}>{VERFUEGBAR.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            </label>
          )}
          <ModellFelder stelle={s} />
          <Knopf art="haupt" onClick={() => setOffen(false)}>Fertig</Knopf>
        </div>
      )}
    </div>
  );
}
