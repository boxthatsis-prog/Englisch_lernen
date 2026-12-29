import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { aktuelleLektion } from '../kern/kurs.ts';
import { faellige } from '../kern/wiederholung.ts';
import { ART } from './geraet.ts';
import { gibtEs } from './inhalte.ts';
import { fehlerMelden, meldungWeg, useApp, useEinst, useStand } from './zustand.ts';
import { Laden, linie, Nurbild } from './teile/teile.tsx';
import { Symbol, type SymbolName } from './teile/symbole.tsx';
import { Heute } from './seiten/Heute.tsx';
import { Kurs } from './seiten/Kurs.tsx';
import { Start } from './seiten/Start.tsx';
import { LektionSeite, SchrittSeite } from './seiten/Lektion.tsx';
import { Ueben } from './seiten/Ueben.tsx';
import { Mehr } from './seiten/Mehr.tsx';
import { StandtestSeite } from './seiten/Standtest.tsx';

const spaeter = <P extends object>(holen: () => Promise<ComponentType<P>>) => lazy(() => holen().then((x) => ({ default: x })));
const Lehrer = spaeter(() => import('./seiten/Lehrer.tsx').then((m) => m.Lehrer));
const Fortschritt = spaeter(() => import('./seiten/Fortschritt.tsx').then((m) => m.Fortschritt));
const Einstellungen = spaeter(() => import('./seiten/Einstellungen.tsx').then((m) => m.EinstellungenSeite));

export function useWeg(): string[] {
  const lesen = () => decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
  const [w, setW] = useState(lesen);
  useEffect(() => {
    const h = () => setW(lesen());
    addEventListener('hashchange', h);
    return () => removeEventListener('hashchange', h);
  }, []);
  return w;
}

const HAUPT: { id: string; name: string; symbol: SymbolName }[] = [
  { id: 'heute', name: 'Heute', symbol: 'heute' }, { id: 'kurs', name: 'Kurs', symbol: 'kurs' }, { id: 'ueben', name: 'Üben', symbol: 'ueben' }, { id: 'lehrer', name: 'Lehrer', symbol: 'lehrer' },
];
const NEBEN: typeof HAUPT = [{ id: 'standtest', name: 'Standtest', symbol: 'suche' }, { id: 'fortschritt', name: 'Fortschritt', symbol: 'fortschritt' }, { id: 'einstellungen', name: 'Einstellungen', symbol: 'zahnrad' }];

export function App() {
  const bereit = useApp((a) => a.bereit);
  const stand = useStand();
  const { aussehen } = useEinst();
  const w = useWeg();
  useEffect(() => {
    if (aussehen === 'auto') delete document.documentElement.dataset.farben;
    else document.documentElement.dataset.farben = aussehen;
    // Uhr und Akku oben müssen zur App passen, nicht zum Handy.
    if (ART === 'android') void SystemBars.setStyle({ style: aussehen === 'auto' ? SystemBarsStyle.Default : aussehen === 'dunkel' ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
  }, [aussehen]);
  if (!bereit) return <><Laden text="Einen Moment" /><Meldungen /></>;
  if (!stand.profil.start || w[0] === 'start') return <><Start nochmal={!!stand.profil.start} /><Meldungen /></>;

  const [seite = 'heute', zwei = '', drei = ''] = w;
  // Beim Üben stört die Navigation nur.
  const still = (seite === 'lektion' && !!drei) || (seite === 'ueben' && !!zwei && !['wortschatz', 'fehler'].includes(zwei)) || (seite === 'standtest' && zwei === 'los');
  const offen = faellige(Object.values(stand.karten).map((karte) => ({ karte }))).length;
  const unter = seite === 'lektion' ? 'kurs' : seite;
  const punkt = (p: (typeof HAUPT)[number]) => (
    <a key={p.id} href={`#/${p.id}`} aria-current={unter === p.id ? 'page' : undefined}><Symbol name={p.symbol} /><span>{p.name}</span>{p.id === 'ueben' && offen > 0 && <b className="zaehler" aria-label={`${offen} Wörter zu wiederholen`}>{offen > 99 ? '99+' : offen}</b>}</a>
  );
  return (
    <div className={`app ${still ? 'fokus' : ''}`} style={linie(seite === 'lektion' && gibtEs(zwei) ? zwei : aktuelleLektion(stand))}>
      <nav className="leiste" aria-label="Bereiche">
        <p className="wortmarke">Englisch<br />Werkstatt</p>
        {HAUPT.map(punkt)}
        <a className="nur-schmal" href="#/mehr" aria-current={['mehr', 'standtest', 'fortschritt', 'einstellungen'].includes(seite) ? 'page' : undefined}><Symbol name="mehr" /><span>Mehr</span></a>
        <div className="nur-breit abstand">{NEBEN.map(punkt)}</div>
      </nav>
      <main>
        <Suspense fallback={<Laden />}>
          {seite === 'kurs' ? <Kurs stufe={zwei} />
            : seite === 'lektion' && gibtEs(zwei) ? (drei ? <SchrittSeite key={w.join('/')} id={zwei} schritt={drei} /> : <LektionSeite key={zwei} id={zwei} />)
            : seite === 'ueben' ? <Ueben key={w.join('/')} was={zwei} />
            : seite === 'lehrer' ? <Lehrer reiter={zwei} />
            : seite === 'standtest' ? <StandtestSeite was={zwei} />
            : seite === 'fortschritt' ? <Fortschritt />
            : seite === 'einstellungen' ? <Einstellungen abschnitt={zwei} />
            : seite === 'mehr' ? <Mehr />
            : <Heute />}
        </Suspense>
      </main>
      <Meldungen />
    </div>
  );
}

function Meldungen() {
  const l = useApp((a) => a.meldungen);
  return (
    <div className="meldungen" role="status" aria-live="polite">
      {l.map((m) => <div key={m.id} className={`meldung ${m.art}`}><p>{m.text}</p><Nurbild symbol="kreuz" name="Meldung schließen" onClick={() => meldungWeg(m.id)} /></div>)}
    </div>
  );
}
addEventListener('unhandledrejection', (e) => fehlerMelden(e.reason));
