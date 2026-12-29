import { useEffect, useRef, useState } from 'react';
import { leererStand, zusammenfuehren, type Stand } from '../../kern/stand.ts';
import { REPO } from '../../kern/wolke.ts';
import { dateiSichern, einspielen, ersetzen, mitPcAbgleichen, standLesen } from '../abgleich.ts';
import { ART, bei, IPHONE, oeffnen, pc } from '../geraet.ts';
import { jetztAbgleichen, useWolke, wolkeEinrichten, wolkeTrennen, wolkeUebernehmen } from '../wolke.ts';
import { fehlerMelden, lesen, melden, versuchen } from '../zustand.ts';
import { Fenster, gehe, Knopf } from './teile.tsx';

/* Alle Wege, auf denen ein Lernstand von einem Gerät zum anderen kommt. Sie stehen in den Einstellungen und beim ersten Start. */

export function Abgleichwege() {
  const [datei, setDatei] = useState<Stand | null>(null);
  const wahl = useRef<HTMLInputElement>(null);
  return (
    <>
      <p>PC und Handy haben je einen eigenen Lernstand. Beim Abgleich zählt beides zusammen, nichts geht verloren.</p>
      <WolkeAbgleich />
      {pc ? <PcAbgleich /> : ART === 'android' ? <HandyAbgleich /> : <p className="klein">{IPHONE ? 'Safari' : 'Ein Browser'} darf den PC im WLAN nicht direkt ansprechen. Nimm dafür den automatischen Abgleich oder die Sicherungsdatei: hier sichern, am anderen Gerät einspielen, dort wieder sichern und hier einspielen.</p>}
      <h3>Sicherungsdatei</h3>
      <div className="reihe">
        <Knopf onClick={() => void versuchen(dateiSichern)}>Lernstand sichern</Knopf>
        <Knopf onClick={() => wahl.current?.click()}>Sicherung einspielen</Knopf>
        <input ref={wahl} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void versuchen(async () => setDatei(standLesen(await f.text()))); }} />
      </div>
      <p className="klein">Schlüssel und Einstellungen gehören nicht zur Sicherung.</p>
      {pc && <PcSicherungen beiWahl={setDatei} />}
      {datei && <Einspielen s={datei} zu={() => setDatei(null)} />}
    </>
  );
}
const WolkeHinweis = () => (useWolke().repo ? <p className="klein">Wenn du etwas löschst oder ersetzt, wird der automatische Abgleich auf diesem Gerät getrennt. Sonst käme der alte Stand gleich wieder zurück.</p> : null);
export function LernstandLoeschen() {
  const [offen, setOffen] = useState(false);
  return (
    <>
      <Knopf art="text" onClick={() => setOffen(true)}>Lernstand auf diesem Gerät löschen</Knopf>
      {offen && (
        <Fenster titel="Wirklich von vorn anfangen?" zu={() => setOffen(false)}>
          <p>Alle Wörter, Ergebnisse, Fehler und Texte auf diesem Gerät werden gelöscht. Sichere den Lernstand vorher, wenn du ihn noch brauchst.</p>
          <WolkeHinweis />
          <div className="reihe"><Knopf art="haupt" onClick={() => void versuchen(dateiSichern)}>Erst sichern</Knopf><Knopf art="gefahr" onClick={() => void versuchen(async () => (await wolkeTrennen(), ersetzen(leererStand()), setOffen(false), gehe('heute')))}>Endgültig löschen</Knopf></div>
        </Fenster>
      )}
    </>
  );
}

/** Seite bei GitHub, auf der Name, Laufzeit und Recht schon eingetragen sind. Das Repo wählt der Nutzer dort selbst. */
const NEUER_SCHLUESSEL = 'https://github.com/settings/personal-access-tokens/new?name=Englisch-Werkstatt&description=Abgleich+des+Lernstands&contents=write&expires_in=366';
const NEUES_REPO = `https://github.com/new?name=${REPO}&visibility=private`;

function WolkeAbgleich() {
  const { repo, laeuft, zuletzt, problem } = useWolke();
  const [auf, setAuf] = useState(false);
  const [zu, setZu] = useState(false);
  if (!repo || auf)
    return (
      <>
        <h3>Automatisch über GitHub</h3>
        <p className="klein">Der Lernstand liegt verschlüsselt in einem privaten Repo, das nur dir gehört. Beide Geräte holen und speichern ihn von selbst, auch ohne gemeinsames WLAN.</p>
        {auf ? <WolkeFormular fertig={() => setAuf(false)} /> : <Knopf art="haupt" onClick={() => setAuf(true)}>Automatischen Abgleich einrichten</Knopf>}
      </>
    );
  return (
    <>
      <h3>Automatisch über GitHub</h3>
      <p role="status">{laeuft ? 'Gleicht gerade ab …' : problem || (zuletzt ? `Eingerichtet. Zuletzt abgeglichen: ${new Date(zuletzt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr.` : 'Eingerichtet. Seit dem Start noch nicht abgeglichen.')}</p>
      <p className="klein">Abgeglichen wird beim Öffnen, beim Verlassen und beim Lernen alle fünf Minuten, mit dem Repo „{repo}“.</p>
      <div className="reihe">
        <Knopf disabled={laeuft} onClick={() => void versuchen(async () => (await jetztAbgleichen(), melden('gut', 'Der Lernstand ist abgeglichen.')))}>Jetzt abgleichen</Knopf>
        <Knopf onClick={() => setAuf(true)}>Schlüssel ändern</Knopf>
        <Knopf art="text" onClick={() => setZu(true)}>Trennen</Knopf>
      </div>
      {zu && (
        <Fenster titel="Automatischen Abgleich trennen?" zu={() => setZu(false)}>
          <p>Dieses Gerät vergisst Schlüssel und Passwort. Dein Lernstand bleibt hier und im Repo erhalten.</p>
          <div className="reihe"><Knopf art="gefahr" onClick={() => void versuchen(async () => (await wolkeTrennen(), setZu(false)))}>Trennen</Knopf><Knopf onClick={() => setZu(false)}>Abbrechen</Knopf></div>
        </Fenster>
      )}
    </>
  );
}
function WolkeFormular({ fertig }: { fertig: () => void }) {
  const [repo, setRepo] = useState(REPO);
  const [schluessel, setSchluessel] = useState('');
  const [passwort, setPasswort] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const los = () => versuchen(async () => {
    setLaeuft(true);
    try {
      await wolkeEinrichten(repo, schluessel, passwort);
      melden('gut', 'Der automatische Abgleich ist eingerichtet.');
      fertig();
    } finally {
      setLaeuft(false);
    }
  });
  return (
    <form className="kasten" onSubmit={(e) => (e.preventDefault(), void los())}>
      {ART === 'android' && <p>Ist der automatische Abgleich am PC schon eingerichtet? Dann brauchst du das hier nicht. Gleiche unten einmal im WLAN ab, das Handy übernimmt den Zugang. Klappt das nicht, erstell hier einen zweiten Schlüssel und nimm dasselbe Passwort wie am PC.</p>}
      <ol>
        <li>Du brauchst ein <strong>privates</strong> Repo mit dem Namen „{REPO}“. <button type="button" className="link" onClick={() => oeffnen(NEUES_REPO)}>Repo bei GitHub anlegen</button></li>
        <li><button type="button" className="link" onClick={() => oeffnen(NEUER_SCHLUESSEL)}>Zugangsschlüssel bei GitHub erstellen</button>. Wähle dort „Only select repositories“ und nur dieses Repo. Unter „Permissions“ muss „Contents“ auf „Read and write“ stehen.</li>
        <li>Trag den Schlüssel hier ein und denk dir ein Passwort aus. Mit ihm wird der Lernstand verschlüsselt.</li>
      </ol>
      <label className="feld"><span>Repo</span><input value={repo} autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={(e) => setRepo(e.target.value)} /></label>
      <label className="feld"><span>Zugangsschlüssel</span><input type="password" value={schluessel} autoComplete="off" placeholder="github_pat_…" onChange={(e) => setSchluessel(e.target.value)} /></label>
      <label className="feld"><span>Passwort für den Lernstand, mindestens zehn Zeichen</span><input type="password" value={passwort} autoComplete="off" onChange={(e) => setPasswort(e.target.value)} /></label>
      <p className="klein">Schreib dir das Passwort auf. Auf jedem Gerät gilt dasselbe, und niemand kann es zurücksetzen. Beides bleibt verschlüsselt auf deinen Geräten.</p>
      <div className="reihe"><Knopf art="haupt" type="submit" disabled={laeuft || !schluessel || !passwort}>{laeuft ? 'Prüft …' : 'Einrichten'}</Knopf><Knopf onClick={fertig}>Abbrechen</Knopf></div>
    </form>
  );
}

function Einspielen({ s, zu }: { s: Stand; zu: () => void }) {
  const zahl = (x: Stand) => `${Object.values(x.karten).filter((k) => k.mal > 0).length} geübte Wörter, ${Object.keys(x.schritte).filter((k) => k.endsWith('/test')).length} Tests, ${Object.keys(x.tage).length} Tage`;
  const jetzt = lesen().stand;
  return (
    <Fenster titel="Sicherung einspielen" zu={zu}>
      <p>In der Datei: {zahl(s)}.</p><p>Auf diesem Gerät: {zahl(jetzt)}.</p><p>Zusammen wären es: {zahl(zusammenfuehren(jetzt, s))}.</p>
      <WolkeHinweis />
      <div className="reihe"><Knopf art="haupt" onClick={() => (einspielen(s), melden('gut', 'Beide Lernstände sind zusammengeführt.'), zu())}>Zusammenführen</Knopf><Knopf onClick={() => void versuchen(async () => (await wolkeTrennen(), ersetzen(s), melden('gut', 'Der Lernstand aus der Datei gilt jetzt.'), zu()))}>Nur die Datei behalten</Knopf></div>
    </Fenster>
  );
}
function PcAbgleich() {
  const { repo } = useWolke();
  const [da, setDa] = useState<{ adressen: string[]; code: string } | null>(null);
  useEffect(() => bei('abgleich', (d) => {
    if (d.stand) {
      einspielen(standLesen(d.stand));
      melden('gut', 'PC und Handy haben jetzt denselben Lernstand.');
    } else melden('hinweis', 'Der Abgleich ist beendet.');
    setDa(null);
    if (d.stand) void pc!.abgleichBeenden();
  }), []);
  useEffect(() => () => void pc!.abgleichBeenden(), []);
  if (!da) return <><h3>Mit dem Handy im selben WLAN</h3><p className="klein">Beide Geräte müssen im selben WLAN sein. Der Lernstand geht verschlüsselt direkt vom Handy zum PC und zurück.{repo && ' Das Handy bekommt dabei auch den Zugang zum automatischen Abgleich.'}</p><Knopf art="haupt" onClick={() => void versuchen(async () => setDa(await pc!.abgleichStarten(JSON.stringify(lesen().stand))))}>Abgleich starten</Knopf></>;
  return (
    <div className="kasten abgleichcode">
      <p>Öffne am Handy „Mehr“, „PC und Handy abgleichen“ und tippe das ein:</p>
      <dl><div><dt>Adresse</dt><dd>{da.adressen.length ? da.adressen.join(' oder ') : 'Kein WLAN gefunden'}</dd></div><div><dt>Code</dt><dd>{da.code}</dd></div></dl>
      <p className="klein" role="status">Offen für fünf Minuten. Fragt die Firewall, erlaube den Zugriff in privaten Netzwerken.</p>
      <Knopf onClick={() => (void pc!.abgleichBeenden(), setDa(null))}>Abbrechen</Knopf>
    </div>
  );
}
function HandyAbgleich() {
  const [adresse, setAdresse] = useState(localStorage.getItem('pc-adresse') ?? '');
  const [code, setCode] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const los = () => versuchen(async () => {
    setLaeuft(true);
    try {
      const { wolke } = await mitPcAbgleichen(adresse, code);
      localStorage.setItem('pc-adresse', adresse);
      setCode('');
      melden('gut', (await wolkeUebernehmen(wolke)) ? 'PC und Handy haben jetzt denselben Lernstand. Ab jetzt geht das von selbst.' : 'PC und Handy haben jetzt denselben Lernstand.');
    } finally {
      setLaeuft(false);
    }
  });
  return (
    <form onSubmit={(e) => (e.preventDefault(), void los())}>
      <h3>Mit dem PC im selben WLAN</h3>
      <p className="klein">Öffne am PC „Einstellungen“, „Abgleich starten“. Dort stehen Adresse und Code. Beide Geräte müssen im selben WLAN sein.</p>
      <div className="zweispaltig"><label className="feld"><span>Adresse</span><input value={adresse} inputMode="decimal" placeholder="192.168.178.20" onChange={(e) => setAdresse(e.target.value)} /></label><label className="feld"><span>Code</span><input value={code} autoCapitalize="characters" autoComplete="off" placeholder="ABCDE-12345" onChange={(e) => setCode(e.target.value)} /></label></div>
      <Knopf art="haupt" type="submit" disabled={laeuft || !adresse || !code}>{laeuft ? 'Gleicht ab …' : 'Abgleichen'}</Knopf>
    </form>
  );
}
function PcSicherungen({ beiWahl }: { beiWahl: (s: Stand) => void }) {
  const [l, setL] = useState<Awaited<ReturnType<NonNullable<typeof pc>['sicherungen']>>>([]);
  useEffect(() => void pc!.sicherungen().then(setL, fehlerMelden), []);
  return (
    <details><summary>Automatische Sicherungen ({l.length})</summary>
      <p className="klein">Das Programm legt jeden Lerntag eine Sicherung in „Dokumente“ ab und behält die letzten 21. <button type="button" className="link" onClick={() => void versuchen(() => pc!.sicherungenZeigen())}>Ordner öffnen</button></p>
      <ul className="gemerkt">{l.map((x) => <li key={x.name}><span>{new Date(x.zeit).toLocaleString('de-DE')}</span><Knopf art="text" onClick={() => void versuchen(async () => beiWahl(standLesen(await pc!.sicherungLesen(x.name))))}>Einspielen</Knopf></li>)}</ul>
    </details>
  );
}
