import { Fragment, useEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import { stufeVon, STUFEN_NAMEN } from '../../kern/kurs.ts';
import type { StufeId } from '../../kern/inhalt.ts';
import { vorspielen, still } from '../ton.ts';
import { pegel } from '../mikrofon.ts';
import { melden } from '../zustand.ts';
import { Symbol, type SymbolName } from './symbole.tsx';

/** Seite wechseln */
export const gehe = (weg: string, ersetzen = false): void => {
  if (ersetzen) history.replaceState(null, '', `#/${weg}`);
  else location.hash = `/${weg}`;
  if (ersetzen) dispatchEvent(new HashChangeEvent('hashchange'));
};

export const linie = (stufe: StufeId | string): CSSProperties => ({ '--linie': `var(--${stufe.length > 2 ? stufeVon(stufe) : stufe})` }) as CSSProperties;

type KnopfArt = ButtonHTMLAttributes<HTMLButtonElement> & { art?: 'haupt' | 'neben' | 'text' | 'gefahr'; symbol?: SymbolName; hinten?: SymbolName };
export const Knopf = ({ art = 'neben', symbol, hinten, children, className, ...r }: KnopfArt) => (
  <button type="button" {...r} className={`knopf ${art} ${className ?? ''}`}>
    {symbol && <Symbol name={symbol} />}{children != null && <span>{children}</span>}{hinten && <Symbol name={hinten} />}
  </button>
);
export const Nurbild = ({ symbol, name, ...r }: ButtonHTMLAttributes<HTMLButtonElement> & { symbol: SymbolName; name: string }) => (
  <button type="button" title={name} aria-label={name} {...r} className={`nurbild ${r.className ?? ''}`}><Symbol name={symbol} /></button>
);

export const Marke = ({ stufe }: { stufe: StufeId }) => <span className="marke" style={linie(stufe)}>{STUFEN_NAMEN[stufe].kurz}</span>;

/** **fett** und *kursiv*. Kursives ist Englisch und wird so ausgezeichnet, damit Vorleseprogramme es richtig sprechen. */
export function Formatiert({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/).map((t, i) => (t.startsWith('**') && t.length > 4 ? <strong key={i}>{t.slice(2, -2)}</strong> : t.startsWith('*') && t.length > 2 ? <em key={i} lang="en">{t.slice(1, -1)}</em> : <Fragment key={i}>{t}</Fragment>))}</>;
}
/** Antwort der KI: Absätze und Aufzählungen */
export function Absaetze({ text }: { text: string }) {
  const l: ReactNode[] = [];
  let punkte: string[] = [];
  const leeren = () => {
    if (punkte.length) l.push(<ul key={l.length}>{punkte.map((p, i) => <li key={i}><Formatiert text={p} /></li>)}</ul>);
    punkte = [];
  };
  for (const zeile of text.split('\n').map((z) => z.trim())) {
    const p = /^(?:[-•*]|\d+[.)])\s+(.*)$/.exec(zeile);
    if (p) punkte.push(p[1]!);
    else {
      leeren();
      if (zeile) l.push(<p key={l.length}><Formatiert text={zeile.replace(/^#+\s*/, '')} /></p>);
    }
  }
  leeren();
  return <>{l}</>;
}

let stummGesagt = false;
/** Spielt vor und sagt einmal Bescheid, wenn dieses Gerät keine Stimme hat. */
export async function hoerbar(...a: Parameters<typeof vorspielen>): Promise<void> {
  if (!(await vorspielen(...a)) && !stummGesagt) {
    stummGesagt = true;
    melden('hinweis', 'Hierfür gibt es keine Aufnahme, und dieses Gerät hat keine englische Stimme.');
  }
}
export function TonKnoepfe({ text, lektion, wer, gross }: { text: string; lektion?: string | undefined; wer?: string | undefined; gross?: boolean }) {
  const [an, setzen] = useState<'normal' | 'langsam' | null>(null);
  const spielen = async (wie: 'normal' | 'langsam') => {
    if (an === wie) return still();
    setzen(wie);
    await hoerbar(text, { ...(lektion ? { lektion } : {}), ...(wer ? { wer } : {}), langsam: wie === 'langsam' });
    setzen((x) => (x === wie ? null : x));
  };
  return (
    <span className={gross ? 'toene gross' : 'toene'}>
      <Nurbild symbol="ton" name="Anhören" aria-pressed={an === 'normal'} onClick={() => void spielen('normal')} />
      <Nurbild symbol="langsam" name="Langsam anhören" aria-pressed={an === 'langsam'} onClick={() => void spielen('langsam')} />
    </span>
  );
}

/** Balken, die der Stimme folgen */
export function Pegel() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let n = 0;
    const l = [0, 0, 0, 0, 0];
    const u = setInterval(() => {
      l[n++ % 5] = pegel.wert;
      ref.current?.querySelectorAll<HTMLElement>('i').forEach((x, i) => (x.style.transform = `scaleY(${0.15 + 0.85 * l[i]!})`));
    }, 60);
    return () => clearInterval(u);
  }, []);
  return <span className="pegel" ref={ref} aria-hidden="true"><i /><i /><i /><i /><i /></span>;
}

export const Laden = ({ text = 'Lädt' }: { text?: string }) => <p className="laden" role="status"><span className="zug" aria-hidden="true" />{text}</p>;
export const Leer = ({ titel, children }: { titel: string; children: ReactNode }) => <div className="leer"><h2>{titel}</h2>{children}</div>;

/** Seitenkopf. Beim Wechsel springt der Fokus hierher, damit Vorleseprogramme die neue Seite ansagen. */
export function Kopf({ titel, zurueck, children, klein }: { titel: string; zurueck?: string | undefined; children?: ReactNode; klein?: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${titel} · Englisch-Werkstatt`;
    ref.current?.focus({ preventScroll: true });
    scrollTo(0, 0);
  }, [titel]);
  return (
    <header className="kopf">
      {zurueck !== undefined && <Nurbild symbol="zurueck" name="Zurück" onClick={() => gehe(zurueck)} />}
      <div className="kopf-text">{klein && <p className="klein">{klein}</p>}<h1 ref={ref} tabIndex={-1}>{titel}</h1></div>
      {children && <div className="kopf-rechts">{children}</div>}
    </header>
  );
}

/** Dialogfenster mit eingebautem Fokusfang */
export function Fenster({ titel, zu, children }: { titel: string; zu: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} className="fenster" aria-label={titel} onCancel={(e) => (e.preventDefault(), zu())} onClick={(e) => e.target === ref.current && zu()}>
      <div className="fenster-innen"><header><h2>{titel}</h2><Nurbild symbol="kreuz" name="Schließen" onClick={zu} /></header>{children}</div>
    </dialog>
  );
}
/** Lädt etwas einmal und merkt sich Fehler. Der Schlüssel bestimmt, wann neu geladen wird. */
export function useLaden<T>(schluessel: string, holen: () => Promise<T>): { da?: T; fehler?: string } {
  const [s, setzen] = useState<{ fuer: string; da?: T; fehler?: string }>({ fuer: '' });
  useEffect(() => {
    let gilt = true;
    holen().then((da) => gilt && setzen({ fuer: schluessel, da }), (f: Error) => gilt && setzen({ fuer: schluessel, fehler: f.message }));
    return () => {
      gilt = false;
    };
    // Nur der Schlüssel zählt, die Funktion ist bei jedem Zeichnen neu.
  }, [schluessel]);
  return s.fuer === schluessel ? s : {};
}
export const prozent = (n: number): string => `${Math.round(n * 100)} %`;
