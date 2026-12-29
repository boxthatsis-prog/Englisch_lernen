import type { Aufwand, KiModell, KiStelle } from './typen.ts';

/** Alle Stufen von schwach nach stark. Welche davon ein Modell annimmt, ist verschieden. */
export const AUFWAENDE = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] as const satisfies readonly Aufwand[];
export const AUFWAND_NAMEN: Record<Aufwand, string> = { none: 'Aus', minimal: 'Minimal', low: 'Niedrig', medium: 'Mittel', high: 'Hoch', xhigh: 'Sehr hoch', max: 'Maximal', ultra: 'Ultra' };

export interface Stufen {
  stufen: Aufwand[];
  /** Was das Modell nimmt, wenn nichts eingestellt ist, soweit der Anbieter es nennt */
  vorgabe?: Aufwand;
}

type Regel = [muster: RegExp, stufen: string, vorgabe?: Aufwand];
const FUENF = 'low medium high xhigh max';

/**
 * Stufen je Modell laut Anbieter, Stand 27.12.2026. Die erste passende Zeile gilt. Nennt der Anbieter die Stufen
 * in seiner Modellliste selbst (Claude, ChatGPT-Abo, Codex, Ollama), gehen diese Angaben vor.
 */
const REGELN: Partial<Record<KiStelle, Regel[]>> = {
  // https://platform.claude.com/docs/en/build-with-claude/effort
  anthropic: [
    [/haiku-4|sonnet-4-5|opus-4-1|claude-3/, ''],
    [/opus-4-5/, 'low medium high', 'high'],
    [/(opus|sonnet)-4-6/, 'low medium high max', 'high'],
    [/^claude-(opus-5-[56]|sonnet-5-6|haiku-5-5)/, FUENF, 'medium'],
    [/^claude-((fable|mythos|sonnet|opus)-5|opus-4-[78])/, FUENF, 'high'],
    [/^claude-/, FUENF],
  ],
  // https://developers.openai.com/api/docs/guides/reasoning
  openai: [
    [/^gpt-(6\.3-astra|6\.1-sol|6-sol|6-luna|5\.6)/, FUENF, 'medium'],
    [/^gpt-6/, FUENF],
    [/^gpt-5\.5/, 'low medium high xhigh', 'medium'],
    [/^(gpt-5|o\d)/, 'low medium high'],
  ],
  // https://aistudio.google.com/docs/thinking
  google: [
    [/image|banana/, ''],
    [/^gemini-helium/, 'minimal low medium high xhigh', 'high'],
    [/^gemini-4-(neon|hydrogen)/, 'low medium high xhigh', 'high'],
    [/^gemini-(4-carbon|3\.8-flash)/, 'low medium high', 'medium'],
    [/^gemini-3\.6-flash/, 'minimal low medium high', 'medium'],
    [/^gemini-3\.[15]-flash-lite/, 'minimal low medium high', 'minimal'],
    [/^gemini-3\.1-pro/, 'low medium high', 'high'],
    [/^gemini-3-flash/, 'minimal low medium high', 'high'],
    [/^gemini-[3-9]/, 'low high'],
  ],
  // https://docs.mistral.ai/capabilities/reasoning
  mistral: [
    [/^mistral-large-(4|latest)|^mistral-large$/, 'low medium high', 'high'],
    [/^mistral-(small-(2603|latest|4)|medium-(3-5|latest))/, 'none high'],
  ],
  // Was dahintersteckt, weiß nur der Dienst. Lehnt er die Stufe ab, läuft die Anfrage ohne sie.
  kompatibel: [[/./, 'low medium high']],
  // https://code.claude.com/docs/en/model-config
  claude: [[/^$|^(opus|sonnet|haiku|fable|opusplan)$/, FUENF]],
  // Ohne gewähltes Modell nur, was alle Modelle aus `codex debug models` (Version 0.163.0) kennen
  codex: [[/^$/, 'low medium high xhigh'], [/./, FUENF]],
};
// Dieselben Modelle, nur über das Abo
REGELN['chatgpt-abo'] = REGELN.openai!;
REGELN.claude!.push(...REGELN.anthropic!);

/** Welche Stufen nimmt dieses Modell an? `bekannt`: die geladene Modellliste des Anbieters. */
export function stufenVon(stelle: KiStelle, modell: string, bekannt: KiModell[] = []): Stufen {
  const m = bekannt.find((x) => x.id === modell);
  if (m?.stufen) return { stufen: m.stufen, ...(m.vorgabe ? { vorgabe: m.vorgabe } : {}) };
  const [, stufen, vorgabe] = REGELN[stelle]?.find(([r]) => r.test(modell)) ?? [null, ''];
  return { stufen: stufen.split(' ').filter(Boolean) as Aufwand[], ...(vorgabe ? { vorgabe } : {}) };
}

/** Kennt das Modell die gewählte Stufe nicht, gilt die nächstniedrigere, die es kennt. */
export function wirksam(gewaehlt: Aufwand | undefined, stufen: Aufwand[]): Aufwand | undefined {
  if (!gewaehlt || !stufen.length) return undefined;
  const rang = AUFWAENDE.indexOf(gewaehlt);
  return stufen.filter((s) => AUFWAENDE.indexOf(s) <= rang).at(-1) ?? stufen[0];
}

const alsAufwand = (l: unknown[]): Aufwand[] => AUFWAENDE.filter((a) => l.includes(a));

/** Modellkatalog von OpenAI, wie ihn das ChatGPT-Abo und `codex debug models` liefern. Nur Modelle, die zur Auswahl gedacht sind. */
export function katalogLesen(roh: unknown): KiModell[] | null {
  const l = (roh as { models?: unknown } | null)?.models;
  if (!Array.isArray(l)) return null;
  return l.flatMap((m: { slug?: unknown; display_name?: unknown; visibility?: unknown; default_reasoning_level?: unknown; supported_reasoning_levels?: unknown } | null) => {
    if (m?.visibility !== 'list' || typeof m.slug !== 'string' || !MODELLNAME.test(m.slug)) return [];
    const stufen = Array.isArray(m.supported_reasoning_levels) ? alsAufwand(m.supported_reasoning_levels.map((s: { effort?: unknown } | null) => s?.effort)) : undefined;
    const vorgabe = stufen?.find((s) => s === m.default_reasoning_level);
    return [{ id: m.slug, ...(typeof m.display_name === 'string' && m.display_name ? { name: m.display_name } : {}), ...(stufen ? { stufen } : {}), ...(vorgabe ? { vorgabe } : {}) }];
  });
}

/** Angaben von Ollama (`/api/show`), siehe https://docs.ollama.com/capabilities/thinking */
export function ollamaStufen(roh: unknown): Partial<Stufen> {
  const d = roh as { thinking?: { values?: unknown; default?: unknown }; capabilities?: unknown } | null;
  const werte = d?.thinking?.values;
  if (Array.isArray(werte)) {
    // `false` heißt: abschaltbar. Steht es allein, denkt das Modell nie nach.
    const stufen = alsAufwand([...werte, ...(werte.length > 1 && werte.includes(false) ? ['none'] : [])]);
    const vorgabe = stufen.find((s) => s === d!.thinking!.default);
    return { stufen, ...(vorgabe ? { vorgabe } : {}) };
  }
  return Array.isArray(d?.capabilities) ? { stufen: d.capabilities.includes('thinking') ? ['low', 'medium', 'high'] : [] } : {};
}

/** Modellnamen, die gefahrlos in einer Befehlszeile stehen können */
export const MODELLNAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}(\[1m\])?$/;

/**
 * Damit meldet sich das Programm im Terminal, sobald es fertig ist oder eine Erlaubnis braucht. Claude Code über die Datei mit den Hooks
 * (src/main/melder.ts), Codex mit einer Steuerfolge: https://developers.openai.com/codex/config-reference, „tui.notifications“.
 */
export const meldeschalter = (welches: 'claude' | 'codex', hookdatei: string): string[] =>
  welches === 'claude' ? ['--settings', hookdatei] : ['tui.notifications=true', 'tui.notification_method=osc9', 'tui.notification_condition=always'].flatMap((x) => ['-c', x]);

/** Startschalter für Claude Code (`claude --help`) und Codex (`codex --help`). Ohne Auswahl gilt, was im Programm selbst eingestellt ist. */
export const schalter = (welches: 'claude' | 'codex', modell: string, aufwand?: Aufwand): string[] => [
  ...(modell ? ['--model', modell] : []),
  ...(aufwand ? (welches === 'claude' ? ['--effort', aufwand] : ['-c', `model_reasoning_effort=${aufwand}`]) : []),
];
