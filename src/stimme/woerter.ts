/*
 * Zerlegt Text in die Wortstücke, die das Stimmmodell kennt. Die Stücke stehen in einer SentencePiece-Datei (Art „Unigram“, ohne eigene
 * Umschreiberegeln). Gesucht ist die Zerlegung mit der höchsten Summe der Wertungen.
 */

export interface Stueckliste {
  stuecke: Map<string, { nr: number; wert: number }>;
  /** Nummer des Stücks je Byte, für Zeichen, die sonst nicht vorkommen */
  bytes: number[];
  laengstes: number;
  unbekannt: number;
}

/** Liest nur die Stücke aus der Datei (Feld 1 der obersten Ebene, darin 1 = Text, 2 = Wertung, 3 = Art). */
export function stuecklisteLesen(d: Uint8Array): Stueckliste {
  const sicht = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const text = new TextDecoder();
  const l: Stueckliste = { stuecke: new Map(), bytes: [], laengstes: 0, unbekannt: 0 };
  let i = 0;
  let nr = 0;
  const zahl = () => {
    let n = 0;
    for (let s = 1; ; s *= 128) {
      const b = d[i++]!;
      n += (b & 127) * s;
      if (b < 128) return n;
    }
  };
  /** Überspringt ein Feld und sagt, wo sein Inhalt anfängt. */
  const feld = (art: number): number => {
    if (art === 0) return zahl();
    if (art === 2) {
      const laenge = zahl();
      i += laenge;
      return i - laenge;
    }
    i += art === 5 ? 4 : 8;
    return i - (art === 5 ? 4 : 8);
  };
  while (i < d.length) {
    const kopf = zahl();
    const anfang = feld(kopf & 7);
    if (kopf !== 0x0a) continue;
    const ende = i;
    let wort = '';
    let wert = 0;
    let art = 1;
    for (i = anfang; i < ende; ) {
      const k = zahl();
      const wo = feld(k & 7);
      if (k === 0x0a) wort = text.decode(d.subarray(wo, i));
      if (k === 0x15) wert = sicht.getFloat32(wo, true);
      if (k === 0x18) art = wo;
    }
    const roh = art === 6 ? /^<0x([0-9A-F]{2})>$/.exec(wort) : null;
    if (roh) l.bytes[parseInt(roh[1]!, 16)] = nr;
    if (art === 2) l.unbekannt = nr;
    if (art === 1) {
      l.stuecke.set(wort, { nr, wert });
      l.laengstes = Math.max(l.laengstes, wort.length);
    }
    nr++;
  }
  return l;
}

export function zerlegen(text: string, l: Stueckliste): number[] {
  const t = `▁${text.replace(/ /g, '▁')}`;
  /** Beste Zerlegung bis zu jeder Stelle */
  const bis: ({ wert: number; von: number; nr: number | null } | undefined)[] = [{ wert: 0, von: 0, nr: null }];
  for (let a = 0; a < t.length; a++) {
    const vor = bis[a];
    if (!vor) continue;
    const setzen = (e: number, wert: number, nr: number | null) => {
      if (!bis[e] || wert > bis[e].wert) bis[e] = { wert, von: a, nr };
    };
    // Unbekannte Zeichen kosten viel, damit sie nur im Notfall zum Zug kommen.
    setzen(a + (t.codePointAt(a)! > 0xffff ? 2 : 1), vor.wert - 100, null);
    for (let e = a + 1; e <= Math.min(t.length, a + l.laengstes); e++) {
      const s = l.stuecke.get(t.slice(a, e));
      if (s) setzen(e, vor.wert + s.wert, s.nr);
    }
  }
  const nummern: number[] = [];
  for (let e = t.length; e > 0; e = bis[e]!.von) {
    const { nr, von } = bis[e]!;
    if (nr !== null) nummern.unshift(nr);
    else {
      const b = Array.from(new TextEncoder().encode(t.slice(von, e)), (x) => l.bytes[x]);
      nummern.unshift(...(b.every((x) => x !== undefined) ? b : [l.unbekannt]));
    }
  }
  return nummern;
}
