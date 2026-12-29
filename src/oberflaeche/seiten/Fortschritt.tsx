import { useEffect, useRef, useState } from 'react';
import { STUFEN } from '../../kern/inhalt.ts';
import { LEKTIONEN, STUFEN_NAMEN, stufeVon } from '../../kern/kurs.ts';
import { lektionFertig, punkteGesamt, serie, stufenPunkte, tagPlus, tagSumme, tagVon, type Stand } from '../../kern/stand.ts';
import { testverlauf } from '../../kern/standtest.ts';
import { sitzt } from '../../kern/wiederholung.ts';
import { PLAN } from '../inhalte.ts';
import { useStand } from '../zustand.ts';
import { gehe, Knopf, Kopf, linie, Marke } from '../teile/teile.tsx';

const dauer = (s: number): string => (s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);

export function Fortschritt() {
  const s = useStand();
  const karten = Object.values(s.karten).filter((k) => k.mal > 0);
  const fest = karten.filter(sitzt).length;
  const lernt = karten.length - fest;
  const bestanden = LEKTIONEN.filter((x) => lektionFertig(s, x));
  const tage = Object.keys(s.tage);
  const zeit = tage.reduce((n, t) => n + tagSumme(s, t).sekunden, 0);
  const punkte = punkteGesamt(s);
  const test = testverlauf(s.standtests)[0];
  const p = stufenPunkte(punkte);
  const texte = Object.entries(s.texte).sort(([, a], [, b]) => b.zeit - a.zeit);
  // Eigene Wörter gehören nicht zu den 1500 des Kurses.
  const offen = LEKTIONEN.length * 25 - Object.entries(s.karten).filter(([id, k]) => k.mal > 0 && !id.startsWith('eigene/')).length;
  return (
    <div className="seite">
      <Kopf titel="Fortschritt" />
      <dl className="kacheln">
        <div><dt>Lernzeit</dt><dd>{dauer(zeit)}</dd></div>
        <div><dt>Lerntage</dt><dd>{tage.filter((t) => tagSumme(s, t).aufgaben > 0).length}</dd><dd className="dazu">{serie(s)} in Folge</dd></div>
        <div><dt>Lektionen bestanden</dt><dd>{bestanden.length}</dd><dd className="dazu">von {LEKTIONEN.length}</dd></div>
        <div><dt>Punkte</dt><dd>{punkte.toLocaleString('de-DE')}</dd><dd className="dazu">Rang {p.stufe}, noch {p.bis - punkte} bis Rang {p.stufe + 1}</dd></div>
      </dl>
      <section><h2>Dein Stand</h2><div className="reihe"><p>{test ? <>Im Standtest vom {new Date(test.zeit).toLocaleDateString('de-DE')}: <strong>{test.gesamt ? STUFEN_NAMEN[test.gesamt].kurz : 'noch vor A1'}</strong></> : 'Du hast noch keinen Standtest gemacht.'}</p><Knopf onClick={() => gehe('standtest')}>{test ? 'Ergebnis ansehen' : 'Zum Standtest'}</Knopf></div></section>
      <Zeitbild s={s} />
      <section>
        <h2>Wörter</h2>
        <p>{karten.length ? `Du hast ${karten.length} Wörter geübt. ${fest} davon sitzen: Die App rechnet damit, dass du sie mindestens drei Wochen behältst.` : 'Sobald du die ersten Wörter geübt hast, siehst du hier, wie viele schon sitzen.'}</p>
        {karten.length > 0 && (
          <>
            <div className="anteile" role="img" aria-label={`${fest} Wörter sitzen, ${lernt} lernst du gerade`}>{fest > 0 && <i className="fest" style={{ flexGrow: fest }} title={`Sitzen: ${fest}`} />}{lernt > 0 && <i className="lernt" style={{ flexGrow: lernt }} title={`Lernst du gerade: ${lernt}`} />}</div>
            <ul className="legende"><li><i className="fest" />Sitzen: {fest}</li><li><i className="lernt" />Lernst du gerade: {lernt}</li><li>Noch neu im Kurs: {Math.max(0, offen)}</li></ul>
          </>
        )}
      </section>
      <section>
        <h2>Stufen</h2>
        <ul className="stufen">
          {STUFEN.map((x) => {
            const n = bestanden.filter((y) => stufeVon(y) === x).length;
            return <li key={x} style={linie(x)}><Marke stufe={x} /><span>{STUFEN_NAMEN[x].name}</span><span className="strecke" role="progressbar" aria-label={`${STUFEN_NAMEN[x].kurz}: bestandene Lektionen`} aria-valuemin={0} aria-valuemax={12} aria-valuenow={n}><i style={{ width: `${(n / 12) * 100}%` }} /></span><span className="zahl">{n} / 12</span></li>;
          })}
        </ul>
        <p className="klein">Die Stufen folgen dem Europäischen Referenzrahmen (GER). Eine bestandene Stufe in dieser App ist kein Zertifikat. Dafür brauchst du eine Prüfung, zum Beispiel bei Cambridge oder telc.</p>
      </section>
      {bestanden.length > 0 && <section><h2>Das kannst du jetzt</h2><ul className="kannliste">{[...bestanden].reverse().flatMap((x) => PLAN.lektionen.find((y) => y.id === x)!.ziele.map((z) => <li key={x + z}>{z}</li>)).slice(0, 12)}</ul></section>}
      {texte.length > 0 && <section><h2>Deine Texte</h2>{texte.slice(0, 30).map(([id, t]) => <details key={id} className="texteintrag"><summary>{new Date(t.zeit).toLocaleDateString('de-DE')} · {t.auftrag}</summary><p className="textblock" lang="en">{t.text}</p>{t.rueckmeldung && <><h3>Verbessert</h3><p className="textblock" lang="en">{t.rueckmeldung}</p></>}</details>)}</section>}
    </div>
  );
}

const TAGE = 14;
const [HOCH, LINKS, UNTEN, OBEN] = [180, 34, 22, 10];
/** Minuten je Tag, eine Reihe, dazu das Tagesziel als Linie */
function Zeitbild({ s }: { s: Stand }) {
  const heute = tagVon();
  const l = Array.from({ length: TAGE }, (_, i) => tagPlus(heute, i - TAGE + 1)).map((tag) => ({ tag, minuten: Math.round(tagSumme(s, tag).sekunden / 60), aufgaben: tagSumme(s, tag).aufgaben }));
  const [an, setAn] = useState<number | null>(null);
  const [breite, setBreite] = useState(640);
  const flaeche = useRef<HTMLDivElement>(null);
  // In echter Größe gezeichnet, sonst schrumpfte die Schrift am Handy mit.
  useEffect(() => {
    const w = new ResizeObserver(([e]) => setBreite(Math.max(260, Math.round(e!.contentRect.width))));
    w.observe(flaeche.current!);
    return () => w.disconnect();
  }, []);
  const ziel = s.profil.minuten;
  const roh = Math.max(ziel * 1.25, ...l.map((x) => x.minuten), 10);
  const schritt = [5, 10, 15, 30, 60, 120, 240].find((x) => roh / x <= 4) ?? 480;
  const max = Math.ceil(roh / schritt) * schritt;
  const feld = (breite - LINKS) / TAGE;
  const y = (m: number) => OBEN + (HOCH - OBEN - UNTEN) * (1 - m / max);
  const name = (t: string, lang = false) => new Date(`${t}T12:00`).toLocaleDateString('de-DE', lang ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'numeric' });
  const w = Math.min(24, feld * 0.7);
  const d = an === null ? null : l[an]!;
  return (
    <section className="bild">
      <h2>Lernzeit der letzten 14 Tage</h2>
      <p className="klein">Minuten je Tag. Die gestrichelte Linie ist dein Tagesziel.</p>
      <div className="bild-flaeche" ref={flaeche}>
        <svg viewBox={`0 0 ${breite} ${HOCH}`} role="list" aria-label={`Minuten je Tag. Zusammen ${l.reduce((n, x) => n + x.minuten, 0)} Minuten in 14 Tagen, Ziel ${ziel} je Tag.`} onPointerLeave={() => setAn(null)}>
          {Array.from({ length: max / schritt + 1 }, (_, i) => i * schritt).map((m) => <g key={m} aria-hidden="true"><line className="raster" x1={LINKS} x2={breite} y1={y(m)} y2={y(m)} /><text className="achse" x={LINKS - 6} y={y(m) + 4} textAnchor="end">{m}</text></g>)}
          {l.map((x, i) => {
            const [links, oben, h] = [LINKS + i * feld + (feld - w) / 2, y(x.minuten), y(0) - y(x.minuten)];
            const r = Math.min(4, h);
            return (
              <g key={x.tag} tabIndex={0} role="listitem" aria-label={`${name(x.tag, true)}: ${x.minuten} Minuten, ${x.aufgaben} Aufgaben`} onPointerEnter={() => setAn(i)} onFocus={() => setAn(i)} onBlur={() => setAn(null)}>
                <rect x={LINKS + i * feld} y={OBEN} width={feld} height={HOCH - OBEN} fill="transparent" />
                {h > 0 && <path className={`saeule ${an === i ? 'an' : ''}`} d={`M${links},${y(0)}V${oben + r}Q${links},${oben} ${links + r},${oben}H${links + w - r}Q${links + w},${oben} ${links + w},${oben + r}V${y(0)}Z`} />}
                {(TAGE - 1 - i) % (breite < 480 ? 3 : 2) === 0 && <text className="achse" x={links + w / 2} y={HOCH - 5} textAnchor="middle">{name(x.tag)}</text>}
              </g>
            );
          })}
          <line aria-hidden="true" className="ziellinie" x1={LINKS} x2={breite} y1={y(ziel)} y2={y(ziel)} />
          <text aria-hidden="true" className="achse stark" x={LINKS + 6} y={y(ziel) - 6}>Ziel {ziel}</text>
        </svg>
        {d && <div className="hinweisblase" style={{ left: `${((LINKS + (an! + 0.5) * feld) / breite) * 100}%` }} data-rand={an! < 2 ? 'links' : an! > TAGE - 3 ? 'rechts' : undefined}><strong>{d.minuten} min</strong><span>{name(d.tag, true)}</span><span>{d.aufgaben} Aufgaben</span></div>}
      </div>
      <details><summary>Als Tabelle</summary><table className="zahlen"><thead><tr><th scope="col">Tag</th><th scope="col">Minuten</th><th scope="col">Aufgaben</th></tr></thead><tbody>{[...l].reverse().map((x) => <tr key={x.tag}><th scope="row">{name(x.tag, true)}</th><td>{x.minuten}</td><td>{x.aufgaben}</td></tr>)}</tbody></table><p className="klein">Tagesziel: {ziel} Minuten</p></details>
    </section>
  );
}
