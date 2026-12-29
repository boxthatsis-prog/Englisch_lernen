import { z } from 'zod';
import { STUFEN_NAMEN, aktuelleLektion } from './kurs.ts';
import { uebungSchema, type Lektion, type StufeId, type Uebung } from './inhalt.ts';
import { pruefen } from './antwort.ts';
import type { Stand } from './stand.ts';

/*
 * Der KI-Lehrer: Was die KI über den Lernenden erfährt, wie sie unterrichtet und wie ihre Antworten gelesen werden.
 * Die Formate sind bewusst einfach, damit jeder Anbieter sie einhält. Was nicht passt, wird verworfen statt angezeigt.
 */

/* ---------- Was die KI weiß ---------- */

const SPRACHE: Record<StufeId, string> = {
  a1: 'Use only very common words and very short sentences (at most 8 words). Present tense, can, was/were at most. Ask one simple question at a time.',
  a2: 'Use common words and short sentences (at most 12 words). Simple past, going to, present perfect and comparatives are fine. No idioms.',
  b1: 'Use everyday English at natural but clear pace. Explain rare words with simple ones. Conditionals, passive and reported speech are fine.',
  b2: 'Speak natural, idiomatic English as with an advanced learner. Challenge the learner to be precise and to give reasons.',
  bu: 'Speak natural professional English as in a real business situation: polite, clear, to the point. Use typical phrases from meetings, emails and negotiations.',
};
export const niveau = (s: Stand, l?: Lektion): StufeId => l?.stufe ?? (aktuelleLektion(s).slice(0, 2) as StufeId);

/** Die häufigsten offenen Fehler, neueste zuerst */
export const offeneFehler = (s: Stand, n = 12) => Object.values(s.fehler).filter((f) => !f.erledigt).sort((a, b) => b.zeit - a.zeit).slice(0, n);

export function lernender(s: Stand, l?: Lektion): string {
  const st = niveau(s, l);
  const p = s.profil;
  const f = offeneFehler(s).filter((x) => x.antwort);
  return [
    `Learner: an adult whose first language is German. CEFR level right now: ${STUFEN_NAMEN[st].kurz === 'Business' ? 'B2, working on Business English' : STUFEN_NAMEN[st].kurz}.`,
    p.name && `First name: ${p.name}.`,
    p.ziel && `Why they learn English: ${p.ziel}`,
    p.beruf && `Job or interests: ${p.beruf}`,
    l && `Current lesson: "${l.titel}" (${l.thema}). Grammar: ${l.grammatik.titel}. New words: ${l.woerter.map((w) => w.en).join(', ')}.`,
    f.length > 0 && `Recent mistakes (learner → correct): ${f.map((x) => `${x.antwort} → ${x.richtig}`).join(' | ')}`,
  ].filter(Boolean).join('\n');
}

/* ---------- Gespräch ---------- */

const GESPRAECH = `Reply in exactly this format and nothing else:
<antwort>What you say next, in English only. One to three short sentences. Usually end with a question so that the conversation goes on.</antwort>
<korrektur><falsch>the exact words of the learner that were wrong</falsch><richtig>the natural correct version</richtig><warum>one short sentence in German that explains why</warum></korrektur>

Rules for <korrektur>:
- Leave it out completely if the learner's last message was fine or only had typing slips, missing punctuation or lower case letters.
- At most one correction per turn: the mistake that matters most for being understood or that belongs to the learner's level.
- Never mention the correction inside <antwort>. Stay in the conversation.
- If the learner writes German, answer simply in English and put the English version of their sentence into <korrektur>.`;

export const MUENDLICH = 'The learner is speaking and a speech recogniser writes it down. It can mishear words. If something makes no sense, assume a recognition error and do not correct it. Never use emojis, lists or symbols, because your answer is read aloud.';

export function systemRollenspiel(s: Stand, l: Lektion, gesprochen: boolean): string {
  return `You are an experienced English teacher who plays a role so that the learner can practise a real situation.

${lernender(s, l)}

Situation: ${l.sprechen.situation}
Learner's role: ${l.sprechen.deineRolle}
Your role: ${l.sprechen.rolleKi}
The learner should do these things during the conversation:
${l.sprechen.aufgaben.map((a, i) => `${i + 1}. ${a}`).join('\n')}

${SPRACHE[l.stufe]}
Stay in your role. Give the learner chances to do all three things, but do not name the tasks. When all are done, bring the conversation to a friendly natural end within one or two turns.
${gesprochen ? `${MUENDLICH}\n` : ''}
${GESPRAECH}

After that, always add <geschafft>numbers of all tasks the learner has done so far, separated by commas, or 0</geschafft>`;
}

export function systemGespraech(s: Stand, thema: string, gesprochen: boolean): string {
  return `You are a friendly, experienced English teacher having a free conversation with the learner. You are warm, curious and quick to laugh, never childish.

${lernender(s)}
${thema ? `The learner wants to talk about: ${thema}` : 'Pick an interesting topic that fits the learner and start with one easy question.'}

${SPRACHE[niveau(s)]}
Let the learner talk more than you do. React to what they say before you ask the next question.
${gesprochen ? `${MUENDLICH}\n` : ''}
${GESPRAECH}`;
}

export function systemFrage(s: Stand): string {
  return `Du bist ein erfahrener Englischlehrer für deutschsprachige Erwachsene. Der Lernende stellt dir Fragen zu Wörtern, Grammatik, Übersetzungen, Redewendungen oder zum Lernen.

${lernender(s)}

So antwortest du:
- Auf Deutsch, in der Du-Form, freundlich und klar. Englische Beispiele schreibst du *kursiv* und übersetzt sie, wenn sie neu sind.
- Zuerst die Antwort in ein bis zwei Sätzen, dann zwei oder drei kurze Beispiele auf dem Niveau des Lernenden. Höchstens etwa 150 Wörter.
- Wo es hilft, vergleichst du mit dem Deutschen, denn daher kommen die meisten Fehler.
- Schließe mit einer kleinen Aufgabe zum Ausprobieren, wenn es passt.
- Bist du dir bei etwas nicht sicher oder unterscheiden sich britisches und amerikanisches Englisch, sagst du das.
- Nur Absätze, Aufzählungen mit „-“, **fett** und *kursiv*. Keine Überschriften, keine Tabellen, keine Emojis.`;
}

const teil = (t: string, name: string): string | undefined => new RegExp(`<${name}>([\\s\\S]*?)(?:</${name}>|$)`).exec(t)?.[1]?.trim();
export interface Gespraechsantwort {
  text: string;
  korrektur?: { falsch: string; richtig: string; warum: string };
  geschafft: number[];
}
/** Liest auch eine Antwort, die noch unterwegs ist. Hält sich das Modell nicht an das Format, gilt der ganze Text als Antwort. */
export function gespraechLesen(roh: string): Gespraechsantwort {
  const t = teil(roh, 'antwort');
  const rest = roh.replace(/<antwort>[\s\S]*?(<\/antwort>|$)/, '');
  const k = teil(rest, 'korrektur');
  const [falsch, richtig, warum] = k ? [teil(k, 'falsch'), teil(k, 'richtig'), teil(k, 'warum')] : [];
  const fertig = /<\/korrektur>/.test(rest);
  return {
    text: (t ?? roh.replace(/<(korrektur|geschafft)>[\s\S]*$/, '').replace(/<\/?[a-z]*>?$/i, '')).replace(/<\/?[a-z]*$/i, '').trim(),
    ...(fertig && falsch && richtig && falsch.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') !== richtig.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') ? { korrektur: { falsch, richtig, warum: warum ?? '' } } : {}),
    geschafft: (/<geschafft>([\d,\s]*)<\/geschafft>/.exec(rest)?.[1] ?? '').split(',').map(Number).filter((n) => n >= 1 && n <= 3),
  };
}

/* ---------- Antworten als JSON ---------- */

/** Modelle verpacken JSON gern in Text oder Codeblöcke. Gelesen wird vom ersten bis zum letzten Klammerzeichen. */
export function jsonLesen<T>(roh: string, schema: z.ZodType<T>): T | null {
  const [a, b] = [roh.search(/[{[]/), Math.max(roh.lastIndexOf('}'), roh.lastIndexOf(']'))];
  if (a < 0 || b <= a) return null;
  try {
    const r = schema.safeParse(JSON.parse(roh.slice(a, b + 1)));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
const kurz = z.string().trim();
const verbesserung = z.object({ falsch: kurz, richtig: kurz.min(1), warum: kurz });
export const neuesWort = z.object({ en: kurz.min(1).max(80), de: kurz.min(1).max(120), satz: kurz.max(300).catch(''), satzDe: kurz.max(300).catch('') });

export const korrekturSchema = z.object({
  gesamt: kurz.min(1),
  gut: z.array(kurz).max(5).catch([]),
  fehler: z.array(verbesserung).max(20).catch([]),
  verbessert: kurz.min(1),
  punkte: z.array(z.boolean()).catch([]),
  tipp: kurz.catch(''),
});
export type Korrektur = z.infer<typeof korrekturSchema>;

export function systemKorrektur(s: Stand, l?: Lektion): string {
  return `You are an experienced English teacher. You correct a text written by the learner.

${lernender(s, l)}
${l ? `\nTask given to the learner (in German): ${l.schreiben.auftrag}\nThe text should cover these points:\n${l.schreiben.punkte.map((p, i) => `${i + 1}. ${p}`).join('\n')}\nExpected length: about ${l.schreiben.woerter} words.\n` : ''}
Judge the text by what a learner at this level can know. Correct every real mistake. Do not mark correct sentences as wrong just because you would write them differently. Accept British and American spelling. In "verbessert", keep the learner's own ideas and level, change only what is wrong or clearly unnatural.

Answer with one JSON object and nothing else:
{"gesamt": "two or three sentences in German: an honest overall judgement, addressing the learner with du", "gut": ["one or two concrete things that worked well, in German"], "fehler": [{"falsch": "the exact words from the text", "richtig": "the correction", "warum": "one short sentence in German"}], "verbessert": "the whole corrected text in English", "punkte": [${l ? l.schreiben.punkte.map(() => 'true or false').join(', ') : ''}], "tipp": "the one thing to practise next, in German"}
${l ? '"punkte" says for each point whether the text covers it.' : ''}`;
}

export const auswertungSchema = z.object({ gesamt: kurz.min(1), gut: z.array(kurz).max(4).catch([]), fehler: z.array(verbesserung).max(8).catch([]), woerter: z.array(neuesWort).max(8).catch([]), tipp: kurz.catch('') });
export type Auswertung = z.infer<typeof auswertungSchema>;
export function systemAuswertung(s: Stand, l?: Lektion): string {
  return `You are an experienced English teacher. You read a conversation between the learner and an AI partner and give feedback to the learner.

${lernender(s, l)}
Judge only what the learner said. If the text looks like a speech recognition error, ignore it. Do not invent mistakes.

Answer with one JSON object and nothing else:
{"gesamt": "two or three sentences in German, addressing the learner with du: how well did it work, what was understandable", "gut": ["one or two concrete things that worked well, in German, quoting the learner"], "fehler": [{"falsch": "the learner's words", "richtig": "the correct version", "warum": "one short sentence in German"}], "woerter": [{"en": "a useful word or phrase the learner was missing", "de": "German translation", "satz": "short English example at the learner's level", "satzDe": "German translation of the example"}], "tipp": "the one thing to practise next, in German"}
Give at most five mistakes and at most five words, the most useful first.`;
}

/** Ergänzt ein eigenes Wort um Übersetzung und Beispielsatz. */
export const systemWort = (s: Stand): string => `The learner speaks German and is at level ${STUFEN_NAMEN[niveau(s)].kurz}. Complete the vocabulary entry. Keep what is given.
Answer with one JSON object and nothing else: {"en": "the English word or phrase", "de": "German translation, at most three alternatives separated by commas", "satz": "one short natural English example sentence at this level", "satzDe": "German translation of the example"}`;

/** Neue Übungen zu den Fehlern des Lernenden. Jede wird geprüft: Aufbau, eindeutiger Index und ob die eigene Lösung als richtig gilt. */
export function systemUebungen(s: Stand): string {
  const st = niveau(s);
  return `You write exercises for an adult German-speaking learner of English.

${lernender(s)}

Write ten exercises that practise exactly the points behind the recent mistakes. If there are no recent mistakes, practise typical problems of German speakers at this level. ${SPRACHE[st]}
Use everyday situations that fit the learner. Every exercise needs exactly one clearly correct answer, or list all correct answers. Do not reuse the learner's sentences word for word.

Answer with a JSON array and nothing else. Allowed forms:
{"t":"wahl","frage":"English sentence with ___","optionen":["a","b","c"],"richtig":0,"warum":"short reason in German"}
{"t":"luecke","satz":"English sentence with ___","loesung":["all correct answers"],"hilfe":"base form or German word","warum":"short reason in German"}
{"t":"uebersetzen","de":"German sentence","en":["all correct English versions, without contractions"],"warum":"short reason in German"}
{"t":"fehler","satz":"English sentence with one mistake","richtig":["the corrected sentence"],"warum":"short reason in German"}
{"t":"ordnen","de":"German sentence","satz":"English sentence","warum":"short reason in German"}
Mix the forms: three wahl, two luecke, two uebersetzen, two fehler, one ordnen.`;
}
export function uebungenLesen(roh: string): Uebung[] {
  const l = jsonLesen(roh, z.array(z.unknown())) ?? [];
  return l.flatMap((x) => {
    const r = uebungSchema.safeParse(x);
    if (!r.success) return [];
    const u = r.data;
    const ok = (loesungen: string[]) => loesungen.every((a) => pruefen(a, loesungen).urteil === 'richtig');
    const passt =
      u.t === 'wahl' ? u.richtig < u.optionen.length && u.frage.includes('___') && new Set(u.optionen).size === u.optionen.length
      : u.t === 'luecke' ? u.satz.split('___').length === 2 && ok(u.loesung)
      : u.t === 'uebersetzen' ? ok(u.en)
      : u.t === 'fehler' ? ok(u.richtig) && !u.richtig.includes(u.satz)
      : u.t === 'ordnen' ? u.satz.split(' ').length >= 3
      : ok(u.loesung);
    return passt ? [u] : [];
  });
}

/* ---------- Lernordner für Claude Code und Codex ---------- */

export const mitgenommenSchema = z.array(z.discriminatedUnion('art', [
  z.object({ art: z.literal('wort'), en: kurz.min(1).max(80), de: kurz.min(1).max(120), satz: kurz.max(300).catch(''), satzDe: kurz.max(300).catch('') }),
  z.object({ art: z.literal('fehler'), falsch: kurz.min(1).max(300), richtig: kurz.min(1).max(300), warum: kurz.max(400).catch('') }),
])).max(200);
export type Mitgenommen = z.infer<typeof mitgenommenSchema>[number];
export const MITGENOMMEN = 'mitgenommen.json';

/** Anweisung für Claude Code (CLAUDE.md) und Codex (AGENTS.md). Der Nutzer darf sie ändern, die App überschreibt sie dann nicht. */
export const ANLEITUNG = `# Englischunterricht

Du bist hier kein Programmierer, sondern ein erfahrener Englischlehrer für einen deutschsprachigen Erwachsenen. In diesem Ordner liegt kein Code.

## Vor der ersten Antwort
Lies \`lernstand.md\` (Niveau, Ziel, letzte Fehler) und \`lektion.md\` (aktuelle Lektion). Die App schreibt beide Dateien bei jedem Start neu. Ändere sie nicht.

## So unterrichtest du
- Sprich so viel Englisch, wie das Niveau erlaubt. Erklärungen gibst du auf Deutsch, in der Du-Form.
- Im Gespräch: ein bis drei kurze Sätze, dann eine Frage. Der Lernende soll mehr sprechen als du.
- Verbessere höchstens einen Fehler je Antwort, und zwar den wichtigsten: erst falsch, dann richtig, dann in einem Satz warum.
- Bei Spracheingabe kann die Erkennung sich verhören. Ergibt etwas keinen Sinn, frag nach, statt es als Fehler zu werten.
- Sag ehrlich, wie gut etwas war. Kein Lob ohne Grund.
- Bist du dir bei einer Regel nicht sicher, sag das.

## Was die App vom Unterricht behalten soll
Wenn der Lernende „fertig“ sagt oder das Gespräch endet, schreib die nützlichsten neuen Wörter und die wichtigsten Fehler in \`${MITGENOMMEN}\`. Die App liest die Datei ein und wiederholt den Inhalt später. Aufbau:

\`\`\`json
[
  { "art": "wort", "en": "to look forward to", "de": "sich freuen auf", "satz": "I look forward to seeing you.", "satzDe": "Ich freue mich darauf, dich zu sehen." },
  { "art": "fehler", "falsch": "I look forward to see you.", "richtig": "I look forward to seeing you.", "warum": "Nach „look forward to“ steht die ing-Form." }
]
\`\`\`

Höchstens zehn Einträge je Gespräch. Überschreibe die Datei, alte Einträge hat die App schon übernommen. Andere Dateien legst du nicht an, und Befehle führst du nicht aus.
`;

export const lernstandDatei = (s: Stand): string => `# Lernstand\n\n${lernender(s)}\n`;
export const lektionDatei = (l: Lektion): string => `# Lektion ${STUFEN_NAMEN[l.stufe].kurz} ${l.nr}: ${l.titel}

Thema: ${l.thema}

## Ziele
${l.ziele.map((z) => `- ${z}`).join('\n')}

## Wörter
${l.woerter.map((w) => `- ${w.en} = ${w.de}`).join('\n')}

## Grammatik: ${l.grammatik.titel}
${l.grammatik.erklaerung.map((e) => `- ${e}`).join('\n')}

Typische Fehler:
${l.grammatik.fallen.map((f) => `- falsch: ${f.falsch} richtig: ${f.richtig} (${f.warum})`).join('\n')}

## Rollenspiel
Situation: ${l.sprechen.situation}
Rolle des Lernenden: ${l.sprechen.deineRolle}
Deine Rolle: ${l.sprechen.rolleKi}
Dein erster Satz: ${l.sprechen.start}
Aufgaben des Lernenden:
${l.sprechen.aufgaben.map((a) => `- ${a}`).join('\n')}

## Schreibaufgabe
${l.schreiben.auftrag}
${l.schreiben.punkte.map((p) => `- ${p}`).join('\n')}
Etwa ${l.schreiben.woerter} Wörter.
`;

/** Knöpfe im Fenster von Claude Code und Codex. Der Text landet in der Eingabezeile. */
export const AUFTRAEGE = [
  { name: 'Rollenspiel', text: 'Lies lernstand.md und lektion.md. Dann spiel mit mir das Rollenspiel aus lektion.md. Bleib in deiner Rolle und fang mit deinem ersten Satz an.' },
  { name: 'Frei sprechen', text: 'Lies lernstand.md. Dann führ mit mir ein lockeres Gespräch auf Englisch zu einem Thema, das zu mir passt.' },
  { name: 'Text korrigieren', text: 'Lies lernstand.md und lektion.md. Ich schreibe dir gleich einen englischen Text. Korrigiere ihn und erklär mir die Fehler auf Deutsch.' },
  { name: 'Fehler üben', text: 'Lies lernstand.md. Übe mit mir meine letzten Fehler: immer eine kurze Aufgabe, dann warte auf meine Antwort.' },
  { name: 'Grammatik erklären', text: 'Lies lektion.md. Erklär mir die Grammatik der Lektion in eigenen Worten auf Deutsch und frag mich danach ab.' },
  { name: 'Fertig', text: 'Fertig. Fass kurz zusammen, was gut war und was ich üben soll, und schreib mitgenommen.json.' },
] as const;
