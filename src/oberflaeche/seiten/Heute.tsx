import { SCHRITTE, serie, tagSumme, tagVon, type Schritt } from '../../kern/stand.ts';
import { aktuelleLektion, naechsterSchritt, STUFEN_NAMEN, stufeVon } from '../../kern/kurs.ts';
import { testverlauf } from '../../kern/standtest.ts';
import { faellige } from '../../kern/wiederholung.ts';
import { schrittFertig } from '../../kern/stand.ts';
import { PLAN } from '../inhalte.ts';
import { useStand } from '../zustand.ts';
import { gehe, Knopf, Marke } from '../teile/teile.tsx';
import { Symbol, type SymbolName } from '../teile/symbole.tsx';
import { SCHRITT_NAMEN } from './Lektion.tsx';

export function Heute() {
  const s = useStand();
  const id = aktuelleLektion(s);
  const l = PLAN.lektionen.find((x) => x.id === id)!;
  const schritt = naechsterSchritt(s, id);
  const heute = tagSumme(s, tagVon());
  const offen = faellige(Object.values(s.karten).map((karte) => ({ karte }))).length;
  const minuten = Math.floor(heute.sekunden / 60);
  const tage = serie(s);
  const st = stufeVon(id);
  const fahrplan: { name: string; dazu: string; weg: string; symbol: SymbolName; fertig?: boolean }[] = [
    { name: 'Wörter wiederholen', dazu: offen ? `${offen} ${offen === 1 ? 'Wort ist' : 'Wörter sind'} dran` : 'Gerade nichts fällig', weg: 'ueben/wiederholen', symbol: 'karten', fertig: !offen },
    ...SCHRITTE.slice(SCHRITTE.indexOf(schritt), SCHRITTE.indexOf(schritt) + 3).map((x: Schritt) => ({ name: SCHRITT_NAMEN[x].name, dazu: SCHRITT_NAMEN[x].dazu, weg: `lektion/${id}/${x}`, symbol: SCHRITT_NAMEN[x].symbol, fertig: schrittFertig(s, id, x) })),
  ];
  // Angeboten wird der Standtest, solange es keinen gibt und dann wieder nach sechs Wochen.
  const letzter = testverlauf(s.standtests)[0]?.zeit;
  if (!letzter || Date.now() - letzter > 42 * 86_400_000) fahrplan.push({ name: letzter ? 'Standtest wiederholen' : 'Standtest', dazu: letzter ? 'Sieh nach, was sich verbessert hat' : 'Auf welchem Stand bist du?', weg: 'standtest', symbol: 'suche' });
  const stunde = new Date().getHours();
  return (
    <div className="seite heute">
      <header className="gruss"><p>{stunde < 5 ? 'Good evening' : stunde < 12 ? 'Good morning' : stunde < 18 ? 'Good afternoon' : 'Good evening'}{s.profil.name ? `, ${s.profil.name}` : ''}</p></header>
      <section className="anzeige" aria-labelledby="halt">
        <div className="anzeige-kopf"><Marke stufe={st} /><span>{STUFEN_NAMEN[st].name}</span><span className="gleis">Lektion {Number(id.slice(3))}</span></div>
        <p className="anzeige-klein">Nächster Halt</p>
        <h1 id="halt" lang="en">{l.titel}</h1>
        <p className="anzeige-thema">{l.thema}</p>
        <ol className="anzeige-linie" aria-label="Schritte dieser Lektion">
          {SCHRITTE.map((x) => <li key={x} className={schrittFertig(s, id, x) ? 'fertig' : x === schritt ? 'hier' : ''}><span className="unsichtbar">{SCHRITT_NAMEN[x].name}{schrittFertig(s, id, x) ? ', erledigt' : x === schritt ? ', als Nächstes' : ''}</span></li>)}
        </ol>
        <Knopf art="haupt" hinten="weiter" onClick={() => gehe(`lektion/${id}/${schritt}`)}>{SCHRITT_NAMEN[schritt].los}</Knopf>
      </section>
      <div className="heute-unten">
        <section>
          <h2>Fahrplan für heute</h2>
          <ol className="fahrplan">
            {fahrplan.map((p) => (
              <li key={p.weg} className={p.fertig ? 'fertig' : ''}><a href={`#/${p.weg}`}><Symbol name={p.symbol} /><span><strong>{p.name}</strong><small>{p.dazu}</small></span><Symbol name={p.fertig ? 'haken' : 'weiter'} /></a></li>
            ))}
          </ol>
        </section>
        <section className="werte" aria-label="Dein Tag">
          <div className="wert"><p><strong>{minuten}</strong> von {s.profil.minuten} Minuten</p><div className="strecke" role="progressbar" aria-label="Tagesziel" aria-valuemin={0} aria-valuemax={s.profil.minuten} aria-valuenow={Math.min(minuten, s.profil.minuten)}><i style={{ width: `${Math.min(100, (heute.sekunden / 60 / s.profil.minuten) * 100)}%` }} /></div><small>{heute.sekunden >= s.profil.minuten * 60 ? 'Tagesziel geschafft.' : 'Dein Tagesziel'}</small></div>
          <div className="wert"><p><strong>{tage}</strong> {tage === 1 ? 'Tag' : 'Tage'} in Folge</p><small>{tage >= 5 ? 'Ein freier Tag unterbricht die Serie nicht.' : 'Ab fünf Tagen ist ein freier Tag erlaubt.'}</small></div>
          <div className="wert"><p><strong>{heute.punkte}</strong> Punkte heute</p><small>{heute.aufgaben} {heute.aufgaben === 1 ? 'Aufgabe' : 'Aufgaben'}, {heute.gesprochen}-mal gesprochen</small></div>
        </section>
      </div>
    </div>
  );
}
