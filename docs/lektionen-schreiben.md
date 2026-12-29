# Lektionen schreiben

Für alle, die Lektionen in `inhalte/` anlegen oder ändern. Der Aufbau steht in `src/kern/inhalt.ts`, ein Muster in `inhalte/a1/01.json`, die Reihenfolge in `docs/lehrplan.md`. Geprüft wird mit `node werkzeuge/inhalte-pruefen.ts`.

Gelernt wird von Erwachsenen mit Deutsch als Muttersprache. Vieles sprechen sie allein, ohne Lehrkraft. Eine falsche Musterlösung oder eine richtige Antwort, die als falsch gilt, schadet mehr als alles andere.

## Sprache

- Englisch: britische Schreibweise und Wortwahl. Jack spricht amerikanisch. Natürliches, heutiges Englisch, so wie Menschen reden. Jeder Satz muss für sich einen Sinn ergeben.
- Schwierigkeit: Sätze, Dialog und Text benutzen nur Grammatik bis zu dieser Lektion. Unbekannte Wörter kommen unter `lesen.hilfe` oder sind aus dem Zusammenhang klar.
- Deutsch: „du“, kurze Sätze, keine Fachwörter ohne Erklärung, keine Floskeln, keine Gedankenstriche. Übersetzungen klingen deutsch, nicht wörtlich.
- Erklärungen sagen, was man tun muss, und vergleichen mit dem Deutschen, wo es hilft. Englische Beispiele darin in *Sternchen*, Wichtiges in **doppelten Sternchen**.
- `fallen` sind Fehler, die Deutschsprachige wirklich machen.

## Felder

- `woerter`: 25 Stück, die häufigsten und nützlichsten zum Thema, ohne Wiederholung aus früheren Lektionen derselben Stufe. `en` steht in der Grundform: Verben ohne „to“, Nomen ohne Artikel, nur wenn üblich mit Mehrzahlhinweis in `tipp`. `de`: die eine beste Übersetzung, Nomen ohne Artikel. Andere richtige Antworten in `auchDe` und `auchEn`. Der Satz enthält das Wort oder eine Form davon und ist höchstens 12 Wörter lang (B2 und Business 16).
- `tipp` nur, wenn er etwas bringt: falscher Freund, Mehrzahl, unregelmäßige Formen (go, went, gone), amerikanisches Wort. `bild` nur für Dinge, die ein Emoji eindeutig zeigt.
- `uebungen`: 18 Stück, alle zur Grammatik oder zu den Wörtern dieser Lektion, vom Leichten zum Schweren. Mindestens 3 × `luecke`, 3 × `ordnen`, 4 × `uebersetzen`, 2 × `fehler`, 3 × `wahl`, 1 × `umformen`.
  - `wahl`: genau eine Antwort ist richtig, die anderen sind eindeutig falsch, nicht bloß seltener.
  - `luecke`: genau eine Lücke `___`. Aus Satz und `hilfe` muss eindeutig sein, was hineingehört. Alle richtigen Lösungen aufführen.
  - `ordnen`: Aus den Wörtern lässt sich nur dieser Satz bauen. Andere richtige Stellungen in `auch`. `stoerer` sind überzählige Wörter und dürfen keinen zweiten richtigen Satz erlauben.
  - `uebersetzen`: erste Lösung ist die beste, danach alle anderen üblichen. Kurzformen (I'm, don't), Groß- und Kleinschreibung, Satzzeichen und amerikanische Schreibweise gleicht die App selbst ab, also in der Langform schreiben und nicht doppelt aufführen.
  - `fehler`: ein falscher Satz mit genau einem Fehler, `richtig` nennt den berichtigten Satz und andere richtige Fassungen.
  - `umformen`: eine kurze Aufgabe auf Deutsch, ein Satz, die Lösung.
  - `warum`: ein Satz, der den Grund nennt. Weglassen, wenn es nichts zu erklären gibt.
- `dialog`: 12 bis 14 Zeilen, eine kleine Szene mit Anlass, Wendung und etwas Humor, 2 bis 3 Personen. Für Nebenfiguren `frau` oder `mann` und den Namen unter `namen`.
- `lesen`: eine Textsorte aus dem Leben (Nachricht, Aushang, Bewertung, Artikel, E-Mail). Länge: A1 50 bis 90 Wörter, A2 90 bis 140, B1 150 bis 220, B2 und Business 220 bis 320. `deutsch` übersetzt jeden Absatz, Pflicht bis B1.
- Fragen zu Dialog und Text stehen auf Englisch. Die Antwort muss im Text stehen und darf nicht zu erraten sein.
- `aussprache`: ein Laut oder Betonungsmuster, das Deutschsprachigen schwerfällt, über die Stufe verteilt: th (stimmhaft, stimmlos), w und v, r, æ und e, stimmhafte Enden (bad, dogs), i und iː, ʌ und ɑː, stummes h und Buchstaben, -ed-Endungen, Wortbetonung, schwache Formen (to, of, a), verbundenes Sprechen, Satzmelodie. `paare` sind echte Wortpaare, die sich nur in diesem Laut unterscheiden, sonst weglassen.
- `sprechen`: ein Rollenspiel. `situation`, `deineRolle` und `aufgaben` auf Deutsch, `rolleKi` und `start` auf Englisch.
- `schreiben`: ein Auftrag aus dem Leben. `muster` erfüllt ihn vollständig, liegt im Wortumfang und benutzt nur Bekanntes.

Vor dem Abgeben jede Übung selbst lösen und fragen: Gibt es eine zweite richtige Antwort, die hier als falsch gälte?
