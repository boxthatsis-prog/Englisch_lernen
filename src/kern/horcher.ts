/**
 * Entscheidet anhand der Lautstärke, wann jemand spricht und wann er fertig ist. Ohne diese Prüfung ginge auch Stille an die
 * Spracherkennung, und die erfindet dann Wörter.
 */
export class Horcher {
  /** Lautstärke des Raums in Dezibel, lernt mit */
  private raum = -45;
  private gesprochen = 0;
  private gesamt = 0;
  /** Zeit seit dem letzten Wort */
  stille = 0;
  /** So lange Stille beendet das Zuhören. Lässt sich ändern, sobald klar ist, ob der Satz zu Ende ist. */
  pause: number;

  constructor(private readonly o = { pause: 2000, warten: 8000, hoechstens: 120_000 }) {
    this.pause = o.pause;
  }

  /** Hat bisher jemand gesprochen? Ein Klopfen oder Klicken zählt nicht. */
  get stimme(): boolean {
    return this.gesprochen >= 250;
  }

  /** @param pegel Lautstärke in Dezibel, 0 ist das Lauteste. @param ms Zeit seit der letzten Messung */
  messen(pegel: number, ms: number): 'weiter' | 'fertig' | 'nichts' {
    this.gesamt += ms;
    // Leiser wird der Raum sofort, lauter nur langsam: Zwischen den Wörtern sinkt der Wert immer wieder ab.
    this.raum = Math.max(-75, pegel < this.raum ? pegel : this.raum + Math.min(pegel - this.raum, (2 * ms) / 1000));
    if (pegel > Math.max(this.raum + 9, -55)) {
      this.gesprochen += ms;
      this.stille = 0;
    } else this.stille += ms;
    // Einzelne Geräusche in großem Abstand ergeben zusammen keine Stimme.
    if (!this.stimme && this.stille >= 1000) this.gesprochen = 0;
    if (this.gesamt >= this.o.hoechstens) return this.stimme ? 'fertig' : 'nichts';
    if (this.stimme) return this.stille >= this.pause ? 'fertig' : 'weiter';
    return this.gesamt >= this.o.warten ? 'nichts' : 'weiter';
  }
}

export const dezibel = (werte: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < werte.length; i++) s += werte[i]! ** 2;
  return 10 * Math.log10(s / werte.length + 1e-10);
};
