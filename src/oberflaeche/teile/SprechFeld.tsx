import { useEffect, useRef, useState } from 'react';
import type { Ausspracheurteil } from '../../laute/regeln.ts';
import { ausspracheBewerten, ausspracheLaden } from '../aussprache.ts';
import { ART } from '../geraet.ts';
import { aufnehmen, type Aufnahme } from '../mikrofon.ts';
import { eigenes, still } from '../ton.ts';
import { einstellen, fehlerMelden, useEinst } from '../zustand.ts';
import { hoerbar, Knopf, Pegel, prozent, TonKnoepfe } from './teile.tsx';
import { Symbol } from './symbole.tsx';

type Lage = { art: 'bereit' } | { art: 'laedt'; anteil: number } | { art: 'hoert'; stimme: boolean } | { art: 'rechnet' } | { art: 'fertig'; urteil: Ausspracheurteil | null };
export type SprechErgebnis = { anteil: number | null; urteil: Ausspracheurteil | null };

let schonGeladen = ART !== 'web';
async function modellDa(): Promise<boolean> {
  if (schonGeladen) return true;
  return (schonGeladen = !!(await window.caches?.match(new URL('laute/laute.onnx', document.baseURI).href).catch(() => undefined)));
}

/** Einen Satz nachsprechen: anhören, aufnehmen, bewerten, vergleichen */
export function SprechFeld({ text, de, lektion, beiErgebnis }: { text: string; de?: string | undefined; lektion: string; beiErgebnis: (e: SprechErgebnis) => void }) {
  const { bewerten } = useEinst();
  const [lage, setLage] = useState<Lage>({ art: 'bereit' });
  const [fragt, setFragt] = useState(false);
  const aufnahme = useRef<Aufnahme | null>(null);
  const [ton, setTon] = useState<Float32Array | null>(null);
  const weg = useRef(false);
  useEffect(() => {
    weg.current = false;
    return () => {
      weg.current = true;
      aufnahme.current?.abbrechen();
      still();
    };
  }, []);

  const starten = async () => {
    try {
      if (bewerten && !(await modellDa())) return setFragt(true);
      setTon(null);
      setLage({ art: 'hoert', stimme: false });
      // Schon beim Sprechen laden, dann ist das Urteil schneller da
      if (bewerten) void ausspracheLaden().catch(() => undefined);
      const a = await aufnehmen({ pause: 1100, hoechstens: 25_000, beiStimme: () => setLage({ art: 'hoert', stimme: true }) });
      if (weg.current) return a.abbrechen();
      aufnahme.current = a;
      const t = await a.ende;
      aufnahme.current = null;
      if (weg.current) return;
      if (!t) return setLage({ art: 'bereit' });
      setTon(t);
      setLage({ art: 'rechnet' });
      const urteil = bewerten ? await ausspracheBewerten(t, text, lektion).catch((f) => (fehlerMelden(f), null)) : null;
      if (weg.current) return;
      setLage({ art: 'fertig', urteil });
      beiErgebnis({ anteil: urteil?.anteil ?? null, urteil });
    } catch (f) {
      setLage({ art: 'bereit' });
      fehlerMelden(f);
    }
  };
  const modellHolen = async () => {
    setFragt(false);
    setLage({ art: 'laedt', anteil: 0 });
    try {
      await ausspracheLaden((anteil) => setLage({ art: 'laedt', anteil }));
      schonGeladen = true;
    } catch (f) {
      fehlerMelden(f);
    }
    setLage({ art: 'bereit' });
  };
  const u = lage.art === 'fertig' ? lage.urteil : null;
  return (
    <div className="sprechfeld">
      <p className="sprechsatz" lang="en">
        {u ? u.worte.map((w, i) => <span key={i} className={`wort-${w.urteil}`}>{w.wort} </span>) : text}
      </p>
      {de && <p className="deutsch">{de}</p>}
      <TonKnoepfe text={text} lektion={lektion} gross />
      {fragt ? (
        <div className="kasten">
          <p>Damit die App deine Aussprache beurteilen kann, lädt sie einmal ein Modell mit 63 MB. Danach rechnet dein Gerät selbst, auch ohne Internet. Deine Aufnahmen bleiben hier.</p>
          <div className="reihe"><Knopf art="haupt" onClick={() => void modellHolen()}>63 MB laden</Knopf><Knopf onClick={() => (einstellen({ bewerten: false }), setFragt(false))}>Ohne Beurteilung üben</Knopf></div>
        </div>
      ) : lage.art === 'laedt' ? (
        <p role="status">Modell wird geladen: {prozent(lage.anteil)}</p>
      ) : (
        <button type="button" className={`mikro ${lage.art}`} disabled={lage.art === 'rechnet'} onClick={() => (lage.art === 'hoert' ? aufnahme.current?.fertig() : void starten())} aria-label={lage.art === 'hoert' ? 'Aufnahme beenden' : 'Aufnahme starten'}>
          {lage.art === 'hoert' ? <Pegel /> : <Symbol name="mikro" gross />}
        </button>
      )}
      <p className="klein mitte" role="status">
        {lage.art === 'hoert' ? (lage.stimme ? 'Ich höre dich. Nach dem Satz einfach kurz still sein.' : 'Sprich jetzt.') : lage.art === 'rechnet' ? 'Einen Moment, ich höre mir das an.' : lage.art === 'bereit' && !fragt ? 'Tippe auf das Mikrofon und sprich den Satz nach.' : ''}
      </p>
      {lage.art === 'fertig' && (
        <div className="urteil">
          {u ? (
            <>
              <p className="urteil-satz">{u.worte.every((w) => w.urteil === 'gut') ? 'Jedes Wort war klar zu verstehen.' : u.anteil >= 0.7 ? 'Gut zu verstehen.' : 'Einiges war schwer zu erkennen. Hör noch einmal hin und sprich es langsam nach.'}</p>
              {u.hinweise.map((h) => <p key={h.name} className="tipp"><strong lang="en">{h.wort}</strong>: Achte auf {h.name}. {h.tipp}</p>)}
            </>
          ) : <p className="urteil-satz">Hör dir die Aufnahme und das Original an. Wo klingt es anders?</p>}
          {ton && (
            <div className="reihe">
              <Knopf symbol="ohr" onClick={() => void eigenes(ton)}>Meine Aufnahme</Knopf>
              <Knopf symbol="ton" onClick={async () => { await hoerbar(text, { lektion }); await new Promise((ok) => setTimeout(ok, 250)); await eigenes(ton); }}>Vergleichen</Knopf>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
