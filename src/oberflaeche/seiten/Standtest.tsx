import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { pruefen } from '../../kern/antwort.ts';
import { STUFEN, type Fassung, type StufeId } from '../../kern/inhalt.ts';
import { aktuelleLektion, STUFEN_NAMEN, stufeVon } from '../../kern/kurs.ts';
import type { Standtest } from '../../kern/stand.ts';
import { auswerten, BEREICH_NAMEN, BEREICHE, blockBeantwortet, eingesetzt, frageBeantwortet, laufBeginnen, testverlauf, ueberspringen, type Erreicht, type Lauf } from '../../kern/standtest.ts';
import { BEKANNT, PLAN, standtestHolen } from '../inhalte.ts';
import { ablegen, entfernen, holen } from '../speicher.ts';
import { still, tonVorladen } from '../ton.ts';
import { aktiv, fehlerMelden, standAendern, useStand, zeitZaehlen } from '../zustand.ts';
import { gehe, hoerbar, Knopf, Kopf, Laden, linie, Nurbild, useLaden } from '../teile/teile.tsx';

/* Der Standtest: Auf welchem Stand bin ich? Vier Bereiche, ein Ergebnis, das sich mit früher vergleichen lässt */

const TAG = 86_400_000;
const FACH = 'standtest';
const kurz = (e: Erreicht): string => (e === 'aus' ? 'nicht getestet' : e ? STUFEN_NAMEN[e].kurz : 'vor A1');
const datum = (t: number): string => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const angefangen = async (): Promise<Lauf | undefined> => {
  const l = await holen<Lauf>(FACH);
  return l && !l.fertig && Date.now() - l.beginn < TAG ? l : undefined;
};

export function standtestUebernehmen(t: Standtest): void {
  standAendern((s) => ({ ...s, profil: { ...s.profil, start: t.einstieg, eingestuft: Date.now(), geaendert: Date.now() } }));
}

/* ---------- Der Test ---------- */

export function Standtestlauf({ fertig, zu }: { fertig: (t: Standtest) => void; zu: () => void }) {
  const { standtests } = useStand();
  const { da: inhalt, fehler } = useLaden('standtest', standtestHolen);
  const [l, setL] = useState<Lauf | null>(null);
  const kopf = useRef<HTMLHeadingElement>(null);
  useEffect(() => zeitZaehlen(), []);
  useEffect(() => {
    if (fehler) fehlerMelden(new Error(fehler));
    // Beim nächsten Mal kommt die andere Fassung dran.
    if (inhalt) void angefangen().catch(() => undefined).then((alt) => setL(alt ?? laufBeginnen(inhalt.fragen, ((testverlauf(standtests)[0]?.fassung ?? 1) + 1) % 2)));
  }, [inhalt, fehler]);
  const ort = l && `${l.bereich}${l.stufe}${l.gestellt}`;
  useEffect(() => {
    kopf.current?.focus({ preventScroll: true });
    scrollTo(0, 0);
  }, [ort]);
  if (!l || !inhalt) return <Laden />;
  const weiter = (n: Lauf) => {
    aktiv();
    if (!n.fertig) {
      setL(n);
      return void ablegen(FACH, n).catch(fehlerMelden);
    }
    const t = auswerten(n);
    void entfernen(FACH).catch(fehlerMelden);
    standAendern((s) => ({ ...s, standtests: { ...s.standtests, [t.zeit]: t } }));
    fertig(t);
  };
  const nr = BEREICHE.indexOf(l.bereich);
  const text = inhalt.texte[l.stufe][l.fassung]!;
  const block = (richtig: number, schwach?: string[]) => weiter(blockBeantwortet(l, richtig, schwach));
  const f = l.sprache.offen[0];
  return (
    <div className="standtest" style={linie(l.bereich === 'sprache' ? l.sprache.stufe : l.stufe)}>
      <header className="testkopf">
        <Nurbild symbol="kreuz" name="Test unterbrechen" onClick={() => (still(), zu())} />
        <ol aria-label="Bereiche">{BEREICHE.map((b, i) => <li key={b} className={i < nr ? 'fertig' : i === nr ? 'hier' : ''} aria-current={i === nr ? 'step' : undefined}><i />{b === 'sprache' ? 'Grammatik' : BEREICH_NAMEN[b]}</li>)}</ol>
      </header>
      {l.bereich === 'sprache' && f && (
        <>
          <p className="klein">Frage {l.gestellt + 1}</p>
          <h1 className="frage" lang="en" ref={kopf} tabIndex={-1}>{f.frage}</h1>
          <div className="optionen" lang="en">{f.optionen.map((o, i) => <button key={`${l.gestellt}${i}`} type="button" className="option" onClick={() => weiter(frageBeantwortet(l, i === f.richtig, inhalt.fragen))}><span>{o}</span></button>)}</div>
          <Knopf art="text" onClick={() => weiter(frageBeantwortet(l, false, inhalt.fragen))}>Weiß ich nicht</Knopf>
        </>
      )}
      {l.bereich === 'hoeren' && (
        <Fragenblock key={ort} fragen={text.hoeren.fragen} fertig={block}>
          <h1 ref={kopf} tabIndex={-1}>Hören: {text.hoeren.titel}</h1>
          <Hoertext lektion={`test-${l.stufe}`} zeilen={text.hoeren.zeilen} />
          <Knopf art="text" onClick={() => (still(), weiter(ueberspringen(l)))}>Ich kann gerade nichts hören, Bereich überspringen</Knopf>
        </Fragenblock>
      )}
      {l.bereich === 'lesen' && (
        <Fragenblock key={ort} fragen={text.lesen.fragen} fertig={block}>
          <h1 ref={kopf} tabIndex={-1}>Lesen: <span lang="en">{text.lesen.titel}</span></h1>
          <p className="klein">{text.lesen.art}</p>
          <article className="lesetext" lang="en">{text.lesen.absaetze.map((a) => <p key={a}>{a}</p>)}</article>
        </Fragenblock>
      )}
      {l.bereich === 'schreiben' && <Luecken key={ort} saetze={text.schreiben} fertig={block} titel={<h1 ref={kopf} tabIndex={-1}>Schreiben: Ergänze die Sätze</h1>} />}
    </div>
  );
}

const HOECHSTENS = 2;
function Hoertext({ lektion, zeilen }: { lektion: string; zeilen: Fassung['hoeren']['zeilen'] }) {
  const [mal, setMal] = useState(0);
  const [an, setAn] = useState(false);
  const da = useRef(true);
  useEffect(() => {
    da.current = true;
    tonVorladen(lektion);
    return () => {
      da.current = false;
      still();
    };
  }, []);
  const los = async () => {
    setMal(mal + 1);
    setAn(true);
    for (const z of zeilen) {
      if (!da.current) return;
      aktiv();
      await hoerbar(z.en, { lektion, wer: z.wer });
      await new Promise((ok) => setTimeout(ok, 300));
    }
    if (da.current) setAn(false);
  };
  const rest = HOECHSTENS - mal;
  return (
    <div className="hoertext">
      <p>Lies erst die Fragen, dann hör zu. Du kannst den Text zweimal hören.</p>
      <Knopf art="haupt" symbol="ton" disabled={an || !rest} onClick={() => void los()}>{an ? 'Läuft' : !mal ? 'Abspielen' : rest ? 'Noch einmal hören' : 'Zweimal gehört'}</Knopf>
    </div>
  );
}

function Fragenblock({ fragen, fertig, children }: { fragen: Fassung['lesen']['fragen']; fertig: (richtig: number) => void; children: ReactNode }) {
  const [wahl, setWahl] = useState<Record<number, number>>({});
  const offen = fragen.length - Object.keys(wahl).length;
  return (
    <>
      {children}
      {fragen.map((f, i) => (
        <fieldset key={f.frage} className="testfrage">
          <legend>{i + 1}. {f.frage}</legend>
          {f.optionen.map((o, j) => <button key={o} type="button" className="option" aria-pressed={wahl[i] === j} onClick={() => (aktiv(), setWahl({ ...wahl, [i]: j }))}><span>{o}</span></button>)}
        </fieldset>
      ))}
      <Weiter offen={offen} los={() => fertig(fragen.filter((f, i) => wahl[i] === f.richtig).length)} />
    </>
  );
}

function Luecken({ saetze, fertig, titel }: { saetze: Fassung['schreiben']; fertig: (richtig: number, schwach: string[]) => void; titel: ReactNode }) {
  const [text, setText] = useState<string[]>(saetze.map(() => ''));
  const los = () => {
    const falsch = saetze.filter((s, i) => !text[i]!.trim() || pruefen(text[i]!, [...s.loesungen, ...s.loesungen.map((x) => eingesetzt(s.satz, x))], BEKANNT).urteil === 'falsch');
    fertig(saetze.length - falsch.length, falsch.map((s) => s.kann));
  };
  return (
    <form onSubmit={(e) => (e.preventDefault(), los())}>
      {titel}
      <p>Schreib, was in der Lücke fehlt. Es können mehrere Wörter sein.</p>
      {saetze.map((s, i) => (
        <label key={s.satz} className="feld testluecke">
          <span>{s.de}</span>
          <span lang="en">{s.satz.split('___')[0]}<b>…</b>{s.satz.split('___')[1]}</span>
          <input lang="en" value={text[i]} maxLength={120} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} onChange={(e) => (aktiv(), setText(text.map((t, j) => (j === i ? e.target.value : t))))} />
        </label>
      ))}
      <Weiter offen={text.filter((t) => !t.trim()).length} />
    </form>
  );
}
const Weiter = ({ offen, los }: { offen: number; los?: () => void }) => (
  <div className="unten">
    <Knopf art="haupt" hinten="weiter" type={los ? 'button' : 'submit'} onClick={los}>Weiter</Knopf>
    {offen > 0 && <p className="klein">{offen === 1 ? 'Eine Antwort fehlt' : `${offen} Antworten fehlen`} noch. Was du nicht weißt, darfst du offen lassen.</p>}
  </div>
);

/* ---------- Das Ergebnis ---------- */

export function Ergebnis({ t, frueher }: { t: Standtest; frueher?: Standtest | undefined }) {
  const rang = (e: Erreicht) => (e === 'aus' ? -2 : STUFEN.indexOf(e as StufeId));
  return (
    <section className="testergebnis" aria-label="Dein Ergebnis">
      <h2>{t.gesamt ? `Dein Stand: ${STUFEN_NAMEN[t.gesamt].kurz}` : 'Dein Stand: am Anfang, noch vor A1'}</h2>
      {t.gesamt && <p>{STUFEN_NAMEN[t.gesamt].kann}</p>}
      <ul className="standlinien">
        {BEREICHE.map((b) => {
          const alt = frueher?.[b];
          return (
            <li key={b}>
              <span>{BEREICH_NAMEN[b]}</span>
              <span className="halte" aria-hidden="true">{STUFEN.map((s, i) => <i key={s} style={linie(s)} className={i <= rang(t[b]) ? 'an' : ''} />)}</span>
              <strong>{kurz(t[b])}</strong>
              {alt !== undefined && alt !== 'aus' && t[b] !== 'aus' && <small>{alt === t[b] ? 'wie beim letzten Mal' : `letztes Mal ${kurz(alt)}`}</small>}
            </li>
          );
        })}
      </ul>
      {t.schwach.length > 0 && <><h3>Das saß noch nicht</h3><ul className="kannliste">{t.schwach.map((x) => <li key={x}>{x}</li>)}</ul></>}
      <p className="klein">Als Gesamtstand zählt, was du in allen Bereichen bis auf höchstens einen geschafft hast. Eine Stufe gilt als geschafft, wenn mindestens drei von vier Antworten stimmen. Das ist eine Orientierung aus wenigen Fragen, kein geprüftes Zeugnis. Sprechen misst der Test nicht.</p>
    </section>
  );
}
export const einstiegText = (id: string): string => `${STUFEN_NAMEN[stufeVon(id)].kurz}, Lektion ${Number(id.slice(3))}: „${PLAN.lektionen.find((l) => l.id === id)?.titel}“`;

export function StandtestSeite({ was }: { was: string }) {
  const s = useStand();
  const verlauf = useMemo(() => testverlauf(s.standtests), [s.standtests]);
  const [offen, setOffen] = useState(false);
  useEffect(() => void angefangen().then((l) => setOffen(!!l), () => undefined), [was]);
  if (was === 'los') return <div className="seite"><Standtestlauf fertig={() => gehe('standtest', true)} zu={() => gehe('standtest', true)} /></div>;
  const [t, frueher] = verlauf;
  return (
    <div className="seite">
      <Kopf titel="Auf welchem Stand bist du?" zurueck="mehr" klein="Standtest" />
      {t ? <><p className="klein">Letzter Test: {datum(t.zeit)}</p><Ergebnis t={t} frueher={frueher} /></> : <p className="gross-text">Der Test zeigt dir für Grammatik und Wortschatz, Hören, Lesen und Schreiben, welche Stufe du sicher schaffst: A1, A2, B1, B2 oder Business.</p>}
      {t && t.einstieg !== aktuelleLektion(s) && (
        <div className="einstieg"><p>Dazu passt im Kurs <strong>{einstiegText(t.einstieg)}</strong>.</p><Knopf onClick={() => (standtestUebernehmen(t), gehe('heute'))}>Kurs dort fortsetzen</Knopf></div>
      )}
      <p>Der Test passt sich dir an und endet, sobald deine Grenze gefunden ist, meist nach 15 bis 50 Antworten. Du kannst ihn unterbrechen und am selben Tag weitermachen. Raten ist nicht nötig.{t && ' Beim nächsten Mal bekommst du andere Aufgaben zum Hören, Lesen und Schreiben. Sinnvoll ist das nach einigen Wochen Lernen.'}</p>
      <div className="unten"><Knopf art={t ? 'neben' : 'haupt'} onClick={() => gehe('standtest/los')}>{offen ? 'Test fortsetzen' : t ? 'Noch einmal testen' : 'Test starten'}</Knopf></div>
      {verlauf.length > 1 && (
        <section>
          <h2>Bisherige Ergebnisse</h2>
          <div className="rollbar"><table className="zahlen"><thead><tr><th scope="col">Tag</th><th scope="col">Gesamt</th>{BEREICHE.map((b) => <th key={b} scope="col">{b === 'sprache' ? 'Grammatik' : BEREICH_NAMEN[b]}</th>)}</tr></thead>
            <tbody>{verlauf.map((x) => <tr key={x.zeit}><th scope="row">{new Date(x.zeit).toLocaleDateString('de-DE')}</th><td>{kurz(x.gesamt)}</td>{BEREICHE.map((b) => <td key={b}>{kurz(x[b])}</td>)}</tr>)}</tbody></table></div>
        </section>
      )}
    </div>
  );
}
