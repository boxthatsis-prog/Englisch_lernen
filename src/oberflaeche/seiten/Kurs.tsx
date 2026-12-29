import { useEffect, useRef } from 'react';
import { STUFEN, type StufeId } from '../../kern/inhalt.ts';
import { aktuelleLektion, LEKTIONEN, STUFEN_NAMEN, stufeVon } from '../../kern/kurs.ts';
import { lektionAnteil, lektionFertig } from '../../kern/stand.ts';
import { PLAN } from '../inhalte.ts';
import { useStand } from '../zustand.ts';
import { Kopf, linie, prozent } from '../teile/teile.tsx';
import { Symbol } from '../teile/symbole.tsx';

/** Der ganze Kurs als Liniennetz: fünf Linien mit je zwölf Haltestellen */
export function Kurs({ stufe }: { stufe: string }) {
  const s = useStand();
  const hier = aktuelleLektion(s);
  const st = STUFEN.includes(stufe as StufeId) ? (stufe as StufeId) : stufeVon(hier);
  const l = LEKTIONEN.filter((x) => stufeVon(x) === st);
  const fertig = l.filter((x) => lektionFertig(s, x)).length;
  const hierRef = useRef<HTMLLIElement>(null);
  useEffect(() => void hierRef.current?.scrollIntoView({ block: 'center' }), [st]);
  return (
    <div className="seite" style={linie(st)}>
      <Kopf titel="Kurs" />
      <nav className="linien" aria-label="Stufen">{STUFEN.map((x) => <a key={x} href={`#/kurs/${x}`} style={linie(x)} aria-current={x === st ? 'true' : undefined}>{STUFEN_NAMEN[x].kurz}</a>)}</nav>
      <div className="linien-kopf"><h2>{STUFEN_NAMEN[st].name}</h2><p>{STUFEN_NAMEN[st].kann}</p><p className="klein">{fertig} von 12 Lektionen bestanden</p></div>
      <ol className="stationen">
        {l.map((x) => {
          const p = PLAN.lektionen.find((y) => y.id === x)!;
          const da = lektionFertig(s, x);
          const teil = lektionAnteil(s, x);
          return (
            <li key={x} className={`${da ? 'fertig' : ''} ${x === hier ? 'hier' : ''}`} ref={x === hier ? hierRef : undefined}>
              <a href={`#/lektion/${x}`}>
                <span className="punkt" aria-hidden="true">{da ? <Symbol name="haken" /> : Number(x.slice(3))}</span>
                <span className="station"><strong lang="en">{p.titel}</strong><span>{p.thema}</span><small>{x === hier ? 'Hier geht es weiter' : da ? 'Bestanden' : teil > 0 ? `${prozent(teil)} erledigt` : p.grammatik}</small></span>
              </a>
            </li>
          );
        })}
      </ol>
      {st === 'a1' && <p className="klein">Zur Einordnung: Cambridge nennt als Richtwert für A1 rund 90 bis 100 Lernstunden und bis B2 insgesamt 500 bis 600. Die Lektionen sind dein Gerüst. Dazu gehören Wiederholen und viel Sprechen.</p>}
    </div>
  );
}
