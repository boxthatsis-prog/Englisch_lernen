import { lazy, Suspense, useState, useSyncExternalStore } from 'react';
import { pc } from '../geraet.ts';
import { frageWeg, gemerkte } from '../merker.ts';
import { Gespraech, type GespraechsArt } from '../teile/Gespraech.tsx';
import { KiTor } from '../teile/KiTor.tsx';
import { gehe, Knopf, Kopf, Laden, Nurbild } from '../teile/teile.tsx';
import { ModellWahl } from '../teile/ModellWahl.tsx';
import { Symbol } from '../teile/symbole.tsx';
import { Korrigieren } from './Schreiben.tsx';

const Unterricht = lazy(() => import('../teile/Unterricht.tsx').then((m) => ({ default: m.Unterricht })));

const THEMEN: { name: string; text: string }[] = [
  { name: 'Mein Tag', text: 'What the learner did today and what is planned for tomorrow.' },
  { name: 'Smalltalk', text: 'Light small talk between two people who have just met at a friend’s party.' },
  { name: 'Im Restaurant', text: 'You are a waiter in a restaurant in Bristol. The learner is a guest: ordering, asking about dishes, paying.' },
  { name: 'Auf Reisen', text: 'You work at a hotel reception. The learner checks in, asks about the city and has a small problem with the room.' },
  { name: 'Filme und Serien', text: 'Films and series the learner likes, and why.' },
  { name: 'Am Telefon', text: 'A business phone call. You work for a supplier. The learner calls to change a delivery date.' },
  { name: 'Vorstellungsgespräch', text: 'A friendly job interview. You are the interviewer. Ask about experience, strengths and plans.' },
  { name: 'Meeting', text: 'A short project meeting. You are a colleague. Agree on next steps, who does what, and by when.' },
  { name: 'Verhandlung', text: 'A price negotiation. You are the buyer and want a discount. The learner is the seller.' },
];

export function Lehrer({ reiter }: { reiter: string }) {
  const l = [{ id: '', name: 'Fragen' }, { id: 'gespraech', name: 'Gespräch' }, { id: 'text', name: 'Text prüfen' }, ...(pc ? [{ id: 'claude', name: 'Claude Code' }, { id: 'codex', name: 'Codex' }] : [])];
  return (
    <div className={`seite ${reiter === 'claude' || reiter === 'codex' ? 'breit' : ''}`}>
      <Kopf titel="Lehrer" />
      <nav className="reiter" aria-label="Lehrer">{l.map((x) => <a key={x.id} href={`#/lehrer/${x.id}`} aria-current={x.id === reiter ? 'page' : undefined}>{x.name}</a>)}</nav>
      {(reiter === 'claude' || reiter === 'codex') && pc ? <Suspense fallback={<Laden />}><Unterricht key={reiter} id={reiter} /></Suspense>
        : <KiTor>{reiter === 'gespraech' ? <Frei /> : reiter === 'text' ? <TextPruefen /> : <Fragen />}</KiTor>}
    </div>
  );
}

function Fragen() {
  const gemerkt = useSyncExternalStore(gemerkte.abonnieren, gemerkte.lesen);
  const [was, setWas] = useState<{ nr: number; vorgabe?: string }>({ nr: 0 });
  return (
    <>
      {gemerkt.length > 0 && (
        <details className="kasten" open={!was.nr}><summary>Gemerkte Fragen ({gemerkt.length})</summary>
          <ul className="gemerkt">{gemerkt.map((f) => <li key={f}><button type="button" onClick={() => (setWas({ nr: was.nr + 1, vorgabe: f }), frageWeg(f))}>{f.split('\n').slice(0, 2).join(' · ').replace('Aufgabe: ', '')}</button><Nurbild symbol="muell" name="Frage löschen" onClick={() => frageWeg(f)} /></li>)}</ul>
        </details>
      )}
      <Gespraech key={was.nr} was={{ art: 'frage', ...(was.vorgabe ? { vorgabe: was.vorgabe } : {}) }} />
    </>
  );
}

function Frei() {
  const [was, setWas] = useState<GespraechsArt | null>(null);
  const [eigenes, setEigenes] = useState('');
  if (was) return <><Gespraech was={was} /><div className="reihe"><Knopf art="text" onClick={() => setWas(null)}>Anderes Thema</Knopf></div></>;
  return (
    <>
      <h2>Worüber möchtest du sprechen?</h2>
      <p>Der Lehrer spricht auf deinem Niveau, fragt nach und verbessert dich nur bei dem, was wichtig ist.</p>
      <div className="reihe"><ModellWahl /></div>
      <div className="chips">{THEMEN.map((t) => <button key={t.name} type="button" className="chip" onClick={() => setWas({ art: 'frei', thema: t.text })}>{t.name}</button>)}</div>
      <form className="reihe" onSubmit={(e) => (e.preventDefault(), eigenes.trim() && setWas({ art: 'frei', thema: eigenes.trim() }))}>
        <label className="feld wachsen"><span>Eigenes Thema</span><input value={eigenes} maxLength={300} placeholder="zum Beispiel: Mein neues Projekt vorstellen" onChange={(e) => setEigenes(e.target.value)} /></label>
        <Knopf art="haupt" type="submit" disabled={!eigenes.trim()}>Los</Knopf>
      </form>
      <button type="button" className="lektionstipp" onClick={() => gehe('heute')}><Symbol name="gespraech" /><span>Rollenspiele mit festen Aufgaben findest du in jeder Lektion unter „Sprechen“.</span></button>
    </>
  );
}

function TextPruefen() {
  const [text, setText] = useState('');
  const [an, setAn] = useState(0);
  return (
    <>
      <p>Eine E-Mail, eine Nachricht, ein Absatz: Der Lehrer verbessert deinen englischen Text und erklärt dir auf Deutsch, warum.</p>
      <textarea className="schreibfeld" lang="en" rows={8} value={text} maxLength={6000} spellCheck={false} aria-label="Dein Text" placeholder="Paste or write your text here" onChange={(e) => (setText(e.target.value), setAn(0))} />
      {an === 0 ? <div className="reihe"><ModellWahl /><Knopf art="haupt" disabled={text.trim().split(/\s+/).length < 3} onClick={() => setAn(1)}>Prüfen</Knopf></div> : <Korrigieren key={an} text={text} lektion="text" />}
    </>
  );
}
