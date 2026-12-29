import { Capacitor } from '@capacitor/core';
import type { PcAufrufe, PcBruecke, PcEreignisse } from '../bruecke.ts';

/* Auf welchem Gerät läuft die App? Alles, was sich zwischen PC, Android und Browser unterscheidet, fragt hier nach. */

declare global {
  interface Window {
    pc?: PcBruecke;
  }
}
type Rufe = { [K in keyof PcAufrufe]: (...a: Parameters<PcAufrufe[K]>) => Promise<ReturnType<PcAufrufe[K]>> };

const bruecke = window.pc;
/** Aufrufe an das PC-Programm. Am Handy ist das `null`. */
export const pc: Rufe | null = bruecke
  ? (new Proxy({}, {
      get: (_z, name: keyof PcAufrufe) => async (...a: unknown[]) => {
        const r = await bruecke.rufen(name, a);
        if ('fehler' in r) throw new Error(r.fehler);
        return r.wert;
      },
    }) as Rufe)
  : null;
export const bei = <K extends keyof PcEreignisse>(name: K, fn: (d: PcEreignisse[K]) => void): (() => void) => bruecke?.bei(name, fn as (d: never) => void) ?? (() => undefined);

export const ART: 'pc' | 'android' | 'web' = pc ? 'pc' : Capacitor.getPlatform() === 'android' ? 'android' : 'web';
export const IPHONE = ART === 'web' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export function oeffnen(adresse: string): void {
  if (pc) void pc.oeffnen(adresse);
  else window.open(adresse, '_blank', 'noopener');
}
/** Kurzes Rütteln bei richtig und falsch, wo das Gerät es kann */
export const ruetteln = (muster: number | number[]): void => void navigator.vibrate?.(muster);
