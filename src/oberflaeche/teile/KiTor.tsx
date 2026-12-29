import { useEffect, useState, type ReactNode } from 'react';
import { anbieterInfo, CHATGPT_NUTZUNG, modellVon, nutztAbo, stelleVon } from '../../ki/anbieter.ts';
import type { AboStand, AnbieterId } from '../../ki/typen.ts';
import { oeffnen, pc } from '../geraet.ts';
import { kiBereit, modellListe, SCHLUESSELORT, schluesselDa, schluesselSetzen, VERFUEGBAR } from '../ki.ts';
import { fehlerMelden, kiEinstellen, melden, useEinst } from '../zustand.ts';
import { Knopf, Laden } from './teile.tsx';
import { ModellFelder } from './ModellWahl.tsx';

/** Zeigt den Inhalt, sobald die KI antworten kann. Vorher führt es durch die Einrichtung. */
export function KiTor({ children, ohne }: { children: ReactNode; ohne?: ReactNode }) {
  const e = useEinst().ki;
  const [stand, setStand] = useState<'laedt' | 'bereit' | 'schluessel' | 'zustimmung'>('laedt');
  const [neu, setNeu] = useState(0);
  const schluessel = `${e.anbieter}|${e.chatgptAbo}|${e.erlaubt.join()}|${e.adressen[e.anbieter] ?? ''}|${!!modellVon(e)}|${neu}`;
  useEffect(() => {
    let gilt = true;
    kiBereit().then((s) => gilt && setStand(s), fehlerMelden);
    return () => {
      gilt = false;
    };
  }, [schluessel]);
  if (stand === 'laedt') return <Laden />;
  if (stand === 'bereit') return children;
  return (
    <div className="kitor">
      <section className="kasten">
        <h2>{stand === 'schluessel' ? 'KI-Lehrer einrichten' : 'Darf die App Texte an die KI schicken?'}</h2>
        {stand === 'schluessel' && <><p>Der KI-Lehrer führt Rollenspiele, korrigiert deine Texte und beantwortet Fragen. Wähle, wer antworten soll.</p><AnbieterFelder beiAenderung={() => setNeu(neu + 1)} /></>}
        {stand === 'zustimmung' && <Zustimmung />}
      </section>
      {ohne && <section className="ohne-ki">{ohne}</section>}
    </div>
  );
}

function Zustimmung() {
  const e = useEinst().ki;
  const a = anbieterInfo(e.anbieter);
  return (
    <>
      <p>Damit {a.name} antworten kann, gehen deine Nachrichten und Texte an {a.firma} ({a.ort}). Dazu kommen dein Niveau, die Wörter der Lektion, deine letzten Fehler und, falls du sie eingetragen hast, Vorname, Ziel und Beruf. Tonaufnahmen gehören nicht dazu.</p>
      {a.besonderheit && <p className="klein">{a.besonderheit}</p>}
      <div className="reihe">
        <Knopf art="haupt" onClick={() => kiEinstellen({ erlaubt: [...e.erlaubt, e.anbieter] })}>Einverstanden</Knopf>
        {a.datenschutz && <Knopf art="text" onClick={() => oeffnen(a.datenschutz)}>Datenschutz bei {a.firma}</Knopf>}
        <Knopf art="text" onClick={() => kiEinstellen({ anbieter: e.anbieter === 'anthropic' ? 'openai' : 'anthropic' })}>Anderer Anbieter</Knopf>
      </div>
    </>
  );
}

/** Anbieter, Zugang, Modell und Denkaufwand */
export function AnbieterFelder({ beiAenderung }: { beiAenderung?: () => void }) {
  const e = useEinst().ki;
  const a = anbieterInfo(e.anbieter);
  const [da, setDa] = useState<Set<AnbieterId>>(new Set());
  const [sicher, setSicher] = useState(true);
  const [wert, setWert] = useState('');
  const [prueft, setPrueft] = useState(false);
  const laden = () => schluesselDa().then((s) => (setDa(s.da), setSicher(s.sicher)), fehlerMelden);
  useEffect(() => void laden(), []);
  const speichern = async (neu: string) => {
    try {
      setPrueft(true);
      await schluesselSetzen(e.anbieter, neu);
      setWert('');
      await laden();
      if (neu) {
        // Die Modellliste kostet nichts und zeigt sofort, ob der Schlüssel gilt.
        await modellListe(e.anbieter, true).then(() => melden('gut', `${a.name} ist verbunden.`), (f: Error) => {
          throw new Error(`Der Schlüssel ist gespeichert, aber ${a.name} antwortet nicht: ${f.message}`);
        });
      }
    } catch (f) {
      fehlerMelden(f);
    } finally {
      setPrueft(false);
      beiAenderung?.();
    }
  };
  const abo = nutztAbo(e);
  return (
    <div className="anbieter">
      <div className="chips" role="group" aria-label="Anbieter">{VERFUEGBAR.map((x) => <button key={x.id} type="button" className="chip" aria-pressed={x.id === e.anbieter} onClick={() => (kiEinstellen({ anbieter: x.id }), beiAenderung?.())}>{x.name}{da.has(x.id) && <span className="unsichtbar"> (Schlüssel hinterlegt)</span>}</button>)}</div>
      {e.anbieter === 'openai' && pc && <Abo beiAenderung={beiAenderung} />}
      {!abo && a.braucht !== 'schluessel' && (
        <label className="feld"><span>Adresse</span><input type="url" defaultValue={e.adressen[e.anbieter] ?? a.adresse ?? ''} placeholder="https://…/v1" onBlur={(x) => (kiEinstellen({ adressen: { ...e.adressen, [e.anbieter]: x.target.value.trim() } }), void modellListe(e.anbieter, true).catch(() => undefined), beiAenderung?.())} /></label>
      )}
      {!abo && a.braucht !== 'adresse' && (
        da.has(e.anbieter) ? (
          <div className="reihe"><p>Schlüssel für {a.name} ist hinterlegt.</p><Knopf onClick={() => void speichern('')}>Schlüssel löschen</Knopf></div>
        ) : (
          <form onSubmit={(x) => (x.preventDefault(), wert.trim() && void speichern(wert))}>
            <label className="feld"><span>API-Schlüssel für {a.name}</span><input type="password" value={wert} placeholder={a.schluesselHinweis} autoComplete="off" onChange={(x) => setWert(x.target.value)} /></label>
            <div className="reihe"><Knopf art="haupt" type="submit" disabled={!wert.trim() || prueft}>{prueft ? 'Prüft …' : 'Verbinden'}</Knopf>{a.schluesselSeite && <Knopf art="text" onClick={() => oeffnen(a.schluesselSeite)}>Schlüssel bei {a.firma} anlegen</Knopf>}</div>
            <p className="klein">{SCHLUESSELORT}{!sicher && ' Dieser Computer hat keinen Schlüsselbund, der Schutz ist deshalb schwächer.'} Die Nutzung rechnet der Anbieter nach Verbrauch ab. Setz dir dort am besten eine Obergrenze.</p>
          </form>
        )
      )}
      {a.abo && e.anbieter !== 'openai' && <p className="klein"><strong>Abo?</strong> {pc ? a.abo.text : a.id === 'anthropic' ? 'Max, Ultra und Team enthalten ein monatliches Guthaben für API-Schlüssel (Stand 26.12.2026). Schalte es bei claude.ai unter „Settings“, „Billing“ frei und leg dann den Schlüssel an.' : a.abo.text} <a href={a.abo.mehr} target="_blank" rel="noopener noreferrer">Mehr dazu</a></p>}
      <ModellFelder key={stelleVon(e)} stelle={stelleVon(e)} />
      {a.besonderheit && <p className="klein">{a.besonderheit}</p>}
    </div>
  );
}

function Abo({ beiAenderung }: { beiAenderung?: (() => void) | undefined }) {
  const e = useEinst().ki;
  const [s, setS] = useState<AboStand | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  useEffect(() => void pc!.aboStand().then(setS, fehlerMelden), []);
  const anmelden = async (anderes: boolean) => {
    setLaeuft(true);
    try {
      const n = await pc!.aboAnmelden(anderes);
      setS(n);
      if (n.freigabe) {
        kiEinstellen({ chatgptAbo: true });
        const l = await modellListe('chatgpt-abo', true);
        if (!e.chatgptAboModell && l[0]) kiEinstellen({ chatgptAboModell: l[0].id });
        melden('gut', 'Dein ChatGPT-Abo ist verbunden.');
      } else melden('hinweis', 'Angemeldet, aber ohne die Erlaubnis, dein Abo zu nutzen. Melde dich noch einmal an und stimme dem zu.');
    } catch (f) {
      fehlerMelden(f);
    } finally {
      setLaeuft(false);
      beiAenderung?.();
    }
  };
  if (!s) return null;
  return (
    <div className="kasten abo">
      <p><strong>Mit deinem ChatGPT-Abo</strong></p>
      {s.angemeldet ? (
        <>
          <label className="schalter"><input type="checkbox" checked={e.chatgptAbo} disabled={!s.freigabe} onChange={(x) => (kiEinstellen({ chatgptAbo: x.target.checked }), beiAenderung?.())} /><span>Abo statt API-Schlüssel nutzen{s.konto ? ` (${s.konto})` : ''}</span></label>
          <div className="reihe">{!s.freigabe && <Knopf onClick={() => void anmelden(false)}>Nutzung erlauben</Knopf>}<Knopf art="text" onClick={() => oeffnen(CHATGPT_NUTZUNG)}>Verbrauch ansehen</Knopf><Knopf art="text" onClick={() => void pc!.aboAbmelden().then(async () => (kiEinstellen({ chatgptAbo: false }), setS(await pc!.aboStand()), beiAenderung?.()), fehlerMelden)}>Abmelden</Knopf></div>
        </>
      ) : (
        <><p className="klein">Du meldest dich im Browser bei OpenAI an und erlaubst dieser App, dein Abo zu nutzen. Einen Schlüssel brauchst du dann nicht.</p>
          <div className="reihe">{laeuft ? <><p role="status">Warte auf die Anmeldung im Browser.</p><Knopf onClick={() => void pc!.aboAbbrechen()}>Abbrechen</Knopf></> : <Knopf art="haupt" onClick={() => void anmelden(false)}>Mit ChatGPT anmelden</Knopf>}</div></>
      )}
    </div>
  );
}
