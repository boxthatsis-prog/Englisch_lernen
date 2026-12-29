import type { ReactNode } from 'react';

const WEGE = {
  heute: <><path d="M5 21V4" /><path d="M5 5h13l-3 4 3 4H5" /></>,
  kurs: <><path d="M6 3v18" /><circle cx="6" cy="6" r="2.2" fill="var(--loch, transparent)" /><circle cx="6" cy="17" r="2.2" fill="var(--loch, transparent)" /><path d="M12 6h8M12 17h6" /></>,
  ueben: <><path d="M4 11a8 8 0 0 1 14-4.5L20 8" /><path d="M20 3v5h-5" /><path d="M20 13a8 8 0 0 1-14 4.5L4 16" /><path d="M4 21v-5h5" /></>,
  lehrer: <><path d="M4 5h16v11H11l-5 4v-4H4z" /><path d="M8 9h8M8 12h5" /></>,
  mehr: <path d="M4 7h16M4 12h16M4 17h16" />,
  fortschritt: <path d="M4 20h16M7 20v-6M12 20V9M17 20V4" />,
  zahnrad: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></>,
  ton: <><path d="M4 10v4h4l5 4V6L8 10z" /><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" /></>,
  langsam: <><path d="M3 15h15a4 4 0 0 0 3-3.8c0-1.2-.9-2.2-2.1-2.2-1 0-1.9.8-1.9 1.9V15" /><path d="M4 15a6 6 0 0 1 12 0" /><path d="M6 15v3M14 15v3" /></>,
  mikro: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  stopp: <rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" />,
  haken: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  kreuz: <path d="M6 6l12 12M18 6L6 18" />,
  weiter: <path d="M9 5l7 7-7 7" />,
  zurueck: <path d="M15 5l-7 7 7 7" />,
  buch: <><path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2z" /><path d="M12 6v14" /></>,
  stift: <><path d="M4 20l1-4L16 5l3 3L8 19z" /><path d="M14 7l3 3" /></>,
  ohr: <><path d="M7 10a5 5 0 0 1 10 0c0 4-4 4.5-4 8a3 3 0 0 1-5 1.5" /><path d="M10 10a2 2 0 0 1 4 0c0 1.5-1.5 2-2 3" /></>,
  mund: <><path d="M3 12c3-5 6-5 9-3 3-2 6-2 9 3-3 5-6 6-9 6s-6-1-9-6z" /><path d="M3 12h18" /></>,
  gespraech: <><path d="M3 5h12v8H8l-3 3v-3H3z" /><path d="M18 9h3v8h-2v3l-3-3h-5v-1" /></>,
  regel: <><path d="M5 4h14v16H5z" /><path d="M9 8h6M9 12h6M9 16h3" /></>,
  karten: <><rect x="4" y="7" width="12" height="13" rx="1.5" /><path d="M8 4h12v13" /></>,
  blitz: <path d="M13 3L5 14h6l-1 7 8-11h-6z" />,
  fehler: <><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17v.5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  suche: <><circle cx="11" cy="11" r="6" /><path d="M16 16l4 4" /></>,
  muell: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />,
  telefon: <path d="M6 3l3 5-2 2c1 3 4 6 7 7l2-2 5 3-2 4C11 22 2 13 3 6z" />,
  geraete: <><rect x="3" y="4" width="13" height="10" rx="1.5" /><path d="M7 18h5" /><rect x="16" y="10" width="5" height="10" rx="1" fill="var(--loch, transparent)" /></>,
  auge: <><path d="M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7z" /><circle cx="12" cy="12" r="3" /></>,
} satisfies Record<string, ReactNode>;
export type SymbolName = keyof typeof WEGE;

export const Symbol = ({ name, gross }: { name: SymbolName; gross?: boolean }) => (
  <svg className={gross ? 'symbol gross' : 'symbol'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{WEGE[name]}</svg>
);
