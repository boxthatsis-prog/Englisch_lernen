import { ablegen, holen } from './speicher.ts';

/* Fragen, die beim Üben entstehen und auf den Lehrer warten */
let l: string[] = [];
const hoerer = new Set<() => void>();
void holen<string[]>('fragen').then((x) => x && ((l = x), hoerer.forEach((h) => h())), () => undefined);
const setzen = (neu: string[]) => {
  l = neu;
  hoerer.forEach((h) => h());
  void ablegen('fragen', l).catch(() => undefined);
};
export const frageMerken = (t: string): void => setzen([t, ...l.filter((x) => x !== t)].slice(0, 20));
export const frageWeg = (t: string): void => setzen(l.filter((x) => x !== t));
export const gemerkte = { lesen: () => l, abonnieren: (h: () => void) => (hoerer.add(h), () => void hoerer.delete(h)) };
