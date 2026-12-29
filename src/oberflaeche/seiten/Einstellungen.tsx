import { useEffect, useState, type ReactNode } from 'react';
import type { SpracheStand, Vorlesestimme } from '../../bruecke.ts';
import { anbieterInfo, kostenSchaetzen } from '../../ki/anbieter.ts';
import { ART, oeffnen, pc } from '../geraet.ts';
import { sagen } from '../ton.ts';
import { einstellen, fehlerMelden, kiEinstellen, melden, standAendern, useEinst, useStand, versuchen } from '../zustand.ts';
import { Abgleichwege, LernstandLoeschen } from '../teile/Abgleich.tsx';
import { AnbieterFelder } from '../teile/KiTor.tsx';
import { ModellFelder } from '../teile/ModellWahl.tsx';
import { StimmeLaden } from '../teile/StimmeLaden.tsx';
import { gehe, Knopf, Kopf } from '../teile/teile.tsx';

const TEILE = [['lernen', 'Lernen'], ['ki', 'KI'], ['stimme', 'Stimme und Ton'], ['abgleich', 'Abgleich und Sicherung'], ['aussehen', 'Aussehen'], ['ueber', 'Über die App']] as const;
export function EinstellungenSeite({ abschnitt }: { abschnitt: string }) {
  useEffect(() => {
    if (abschnitt) document.getElementById(`e-${abschnitt}`)?.scrollIntoView();
  }, [abschnitt]);
  return (
    <div className="seite einstellungen">
      <Kopf titel="Einstellungen" />
      <nav className="chips" aria-label="Abschnitte">{TEILE.map(([id, name]) => <a key={id} className="chip" href={`#/einstellungen/${id}`}>{name}</a>)}</nav>
      <Lernen />
      <Ki />
      <Stimme />
      <AbgleichTeil />
      <Aussehen />
      <Ueber />
    </div>
  );
}
const Teil = ({ id, titel, children }: { id: (typeof TEILE)[number][0]; titel: string; children: ReactNode }) => <section id={`e-${id}`} className="tafel"><h2>{titel}</h2>{children}</section>;
const Schalter = ({ an, setzen, name, dazu }: { an: boolean; setzen: (x: boolean) => void; name: string; dazu?: ReactNode }) => <label className="schalter"><input type="checkbox" checked={an} onChange={(e) => setzen(e.target.checked)} /><span>{name}{dazu && <small>{dazu}</small>}</span></label>;

function Lernen() {
  const { profil } = useStand();
  const aendern = (neu: Partial<typeof profil>) => standAendern((s) => ({ ...s, profil: { ...s.profil, ...neu, geaendert: Date.now() } }));
  return (
    <Teil id="lernen" titel="Lernen">
      <div className="zweispaltig">
        <label className="feld"><span>Name</span><input defaultValue={profil.name} maxLength={40} onBlur={(e) => aendern({ name: e.target.value.trim() })} /></label>
        <label className="feld"><span>Tagesziel</span><select value={profil.minuten} onChange={(e) => aendern({ minuten: Number(e.target.value) })}>{[5, 10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} Minuten</option>)}</select></label>
        <label className="feld"><span>Wofür lernst du?</span><input defaultValue={profil.ziel} maxLength={300} onBlur={(e) => aendern({ ziel: e.target.value.trim() })} /></label>
        <label className="feld"><span>Beruf und Hobbys</span><input defaultValue={profil.beruf} maxLength={120} onBlur={(e) => aendern({ beruf: e.target.value.trim() })} /></label>
      </div>
      <div className="reihe"><Knopf onClick={() => gehe('standtest')}>Zum Standtest</Knopf><Knopf onClick={() => gehe('start')}>Startlektion ändern</Knopf></div>
    </Teil>
  );
}

function Ki() {
  const { ki, verbrauch } = useEinst();
  const l = Object.entries(verbrauch.modelle);
  const kosten = l.map(([m, v]) => kostenSchaetzen(m, v.ein, v.aus));
  const summe = kosten.reduce<number>((n, k) => n + (k ?? 0), 0);
  return (
    <Teil id="ki" titel="KI, Modell und Denkaufwand">
      <p>Diese Auswahl gilt für Gespräche, Fragen, Korrekturen und neue Übungen. Du kannst Modell und Denkaufwand auch dort jederzeit umstellen.</p>
      <AnbieterFelder />
      {ki.erlaubt.length > 0 && <div className="reihe"><span>Du sendest Texte an: {ki.erlaubt.map((a) => anbieterInfo(a).firma).join(', ')}.</span><Knopf art="text" onClick={() => kiEinstellen({ erlaubt: [] })}>Zustimmung zurückziehen</Knopf></div>}
      {l.length > 0 && (
        <>
          <h3>Verbrauch in diesem Monat</h3>
          <div className="tabelle"><table className="zahlen"><thead><tr><th scope="col">Modell</th><th scope="col">Anfragen</th><th scope="col">Token hin</th><th scope="col">Token zurück</th><th scope="col">Kosten</th></tr></thead><tbody>{l.map(([m, v], i) => <tr key={m}><th scope="row">{m}</th><td>{v.anfragen}</td><td>{v.ein.toLocaleString('de-DE')}</td><td>{v.aus.toLocaleString('de-DE')}</td><td>{kosten[i] == null ? 'unbekannt' : `${kosten[i]!.toFixed(2).replace('.', ',')} $`}</td></tr>)}</tbody></table></div>
          <p className="klein">Zusammen etwa {summe.toFixed(2).replace('.', ',')} $, gerechnet aus Token mal Listenpreis der Anbieter vom 27.12.2026. Verbindlich ist nur die Abrechnung beim Anbieter. Anfragen über dein Abo stehen hier nicht.</p>
        </>
      )}
      {pc && (
        <>
          <h3>Claude Code</h3><p className="klein">Läuft unter „Lehrer“ mit deinem Claude-Abo.</p><ModellFelder stelle="claude" />
          <h3>Codex</h3><p className="klein">Läuft unter „Lehrer“ mit deinem ChatGPT-Abo.</p><ModellFelder stelle="codex" />
        </>
      )}
    </Teil>
  );
}

function Stimme() {
  const e = useEinst();
  const [s, setS] = useState<SpracheStand | null>(null);
  const [laedt, setLaedt] = useState<'hoeren' | 'stimme' | null>(null);
  const neu = () => void pc?.spracheStand().then(setS, fehlerMelden);
  useEffect(neu, []);
  return (
    <Teil id="stimme" titel="Stimme und Ton">
      <Schalter an={e.selbstAbspielen} setzen={(x) => einstellen({ selbstAbspielen: x })} name="Neue Wörter von selbst vorsprechen" />
      <Schalter an={e.vorlesen} setzen={(x) => einstellen({ vorlesen: x })} name="Antworten des Lehrers vorlesen" />
      <Schalter an={e.bewerten} setzen={(x) => einstellen({ bewerten: x })} name="Aussprache beurteilen" dazu={ART === 'web' ? 'Lädt einmal 63 MB. Gerechnet wird auf deinem Gerät.' : 'Gerechnet wird auf deinem Gerät, nichts wird verschickt.'} />
      <Schalter an={e.toene} setzen={(x) => einstellen({ toene: x })} name="Kurze Klänge bei richtig und falsch" />
      {s && (
        <>
          <h3>Natürliche Stimme für den Lehrer</h3>
          {s.stimmeDa ? <div className="reihe"><div className="chips">{([['vera', 'Vera'], ['charles', 'Charles']] as [Vorlesestimme, string][]).map(([id, name]) => <button key={id} type="button" className="chip" aria-pressed={e.stimme === id} onClick={() => (einstellen({ stimme: id }), void sagen(`Hello, I am ${name}. Nice to meet you.`))}>{name}</button>)}</div></div>
            : s.reicht ? <><p className="klein">Ohne sie liest die Stimme deines Computers vor.</p><Knopf onClick={() => setLaedt('stimme')}>Stimme laden ({Math.round(s.stimmeGroesse / 1e6)} MB)</Knopf></> : <p className="klein">Dieser Computer hat dafür zu wenig Arbeitsspeicher. Es liest die Systemstimme vor.</p>}
          <h3>Spracherkennung</h3>
          {s.da ? <p>Ist geladen. Deine Stimme bleibt auf diesem Computer.</p> : s.reicht ? <Knopf onClick={() => setLaedt('hoeren')}>Spracherkennung laden ({Math.round(s.groesse / 1e6)} MB)</Knopf> : <p className="klein">Dafür reicht der Arbeitsspeicher dieses Computers nicht.</p>}
          {(s.da || s.stimmeDa) && <Knopf art="text" onClick={() => void versuchen(async () => (await pc!.spracheLoeschen(), neu()))}>Geladene Modelle löschen</Knopf>}
        </>
      )}
      {!pc && <p className="klein">{ART === 'android' ? 'Beim Sprechen im Gespräch schreibt die Spracherkennung von Android mit. Je nach Handy läuft sie auf dem Gerät oder bei Google.' : 'Beim Sprechen im Gespräch schreibt die Spracherkennung deines Browsers mit. Je nach Browser geht der Ton dafür an dessen Hersteller, zum Beispiel an Google oder Apple.'}</p>}
      {laedt && <StimmeLaden was={laedt} zu={() => (setLaedt(null), neu())} danach={() => (setLaedt(null), neu(), melden('gut', 'Geladen.'))} />}
    </Teil>
  );
}

const AbgleichTeil = () => <Teil id="abgleich" titel="Abgleich und Sicherung"><Abgleichwege /><LernstandLoeschen /></Teil>;

function Aussehen() {
  const { aussehen } = useEinst();
  return <Teil id="aussehen" titel="Aussehen"><div className="chips" role="group" aria-label="Farben">{([['auto', 'Wie das Gerät'], ['hell', 'Hell'], ['dunkel', 'Dunkel']] as const).map(([id, name]) => <button key={id} type="button" className="chip" aria-pressed={aussehen === id} onClick={() => einstellen({ aussehen: id })}>{name}</button>)}</div></Teil>;
}

const QUELLEN: [string, string][] = [
  ['Stufen A1 bis B2 und Lernstunden (Cambridge English)', 'https://support.cambridgeenglish.org/hc/en-gb/articles/202838506-Guided-learning-hours'],
  ['Verteiltes Lernen und Selbsttests (Dunlosky u. a., 2013)', 'https://doi.org/10.1177/1529100612453266'],
  ['Wiederholungsplan FSRS, Vergleichsmessungen', 'https://expertium.github.io/Benchmark.html'],
  ['Mündliche Korrektur (Lyster und Saito, 2010)', 'https://www.cambridge.org/core/product/4999EE1C8379B2BF026B148EAF373CA1'],
];
function Ueber() {
  const [version, setVersion] = useState(__VERSION__);
  useEffect(() => void pc?.info().then((i) => setVersion(i.version), () => undefined), []);
  return (
    <Teil id="ueber" titel="Über die App">
      <p>Englisch-Werkstatt {version}. 60 Lektionen, 1.500 Wörter, 1.080 Übungen von A1 bis Business English.</p>
      <p>Die Lektionen hat eine KI geschrieben. Ein Prüfprogramm kontrolliert Aufbau und Lösungen, und alle Lektionen wurden in einem zweiten Durchgang von einer KI gegengelesen. Eine Lehrkraft hat sie nicht geprüft. Die Stimmen der Lektionen sind künstlich erzeugt.</p>
      <h3>Worauf sich der Kurs stützt</h3>
      <ul>{QUELLEN.map(([n, a]) => <li key={a}><button type="button" className="link" onClick={() => oeffnen(a)}>{n}</button></li>)}</ul>
      <h3>Lizenzen</h3>
      <p className="klein">Stimmen: Kokoro-82M (Apache-2.0){pc && ', Pocket TTS von Kyutai (CC BY 4.0) mit Sprechern aus VCTK (CC BY 4.0)'}. Aussprache: HuBERT-Modell hubert-base-phoneme-en (Apache-2.0).{pc && ' Spracherkennung: Parakeet TDT 0.6B v3 von NVIDIA (CC BY 4.0).'} Schriften: Overpass, Source Sans 3 und JetBrains Mono (OFL 1.1). Alle weiteren Bausteine stehen in der Datei LIZENZEN-DRITTER.txt.</p>
    </Teil>
  );
}
