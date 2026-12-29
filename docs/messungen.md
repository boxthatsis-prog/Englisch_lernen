# Messungen

Hier steht, woher die Schwellen im Programm kommen und wie gut die eingebaute Technik arbeitet. Gemessen im Dezember 2026 in einem Linux-Container mit vier Prozessorkernen. Zum Teil lief nebenher die Tonerzeugung, dann steht es dabei.

## Aussprache beurteilen

Modell: `Peacockery/hubert-base-phoneme-en` (Apache-2.0), auf 63 MB verkleinert (`oeffentlich/laute/laute.onnx`). Zu jedem Laut entsteht ein Wert: Wie viel wahrscheinlicher ist die Aufnahme mit dem erwarteten Laut als mit dem besten anderen? Je tiefer unter null, desto eher war es ein anderer Laut (`src/laute/gop.ts`).

**Echte Aufnahmen von Lernenden.** Grundlage ist speechocean762 (https://www.openslr.org/101/), ein Datensatz, in dem Fachleute jeden Laut bewertet haben. Die Sprecher haben Mandarin als Muttersprache. Ob die Zahlen für Deutsche genauso gelten, ist damit nicht belegt.

| Schwelle | gemeldete Laute | davon wirklich falsch bewertet | gefundene Fehler |
| --- | --- | --- | --- |
| unter -5 | 13,4 % | 52 % | 76 % |
| unter -7 | 6 % | 59 % | 51 % |

Trennschärfe über alle Schwellen (AUC): 0,922. Eins wäre fehlerfrei, 0,5 wäre Raten.

**Richtige Sätze aus dem Kurs** (2.112 Laute, Computerstimme): Unter -3 lagen 4,2 %, unter -5 noch 2,4 %, unter -7 noch 1,5 %. So oft würde ein richtiger Laut zu Unrecht gemeldet.

**Typisch deutsche Fehler**, mit der Computerstimme nachgestellt (104 Laute, zum Beispiel „sink“ statt „think“): Unter -3 lagen 58 davon.

**Kurze Texte.** Je 40 richtige Aufnahmen aus dem Kurs, gezählt nach Lauten. Auffällig heißt: Das Modell hörte mindestens vier von zehn Lauten anders heraus.

| Laute im Text | 2 | 3 | 4 | 5 | 6 | 7 bis 10 | 11 bis 20 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| auffällig von je 40 | 31 | 16 | 8 | 3 | 7 | je 1 | 0 oder 1 |

An den Aufnahmen liegt es nicht: Zwischen zwei Sätzen derselben Stimme erkannte das Modell 183 von 200 Einzelwörtern, allein stehend 149.

Folgen im Programm (`src/laute/regeln.ts`):

- Die Schwelle ist -5.
- Unter sieben Lauten gibt es kein Urteil. Dann hört man die eigene Aufnahme und das Original nacheinander und entscheidet selbst.
- Etwa jede zweite Meldung ist falscher Alarm. Deshalb nennt das Programm nur Laute, die Deutschen bekanntermaßen schwerfallen (th, w, v, j, g am Wortende), höchstens zwei je Satz, und schreibt „Achte auf …“ statt „falsch“.
- Wer weiterlernen will, kann das jederzeit. Ein gemeldeter Laut kommt nicht ins Fehlerheft.

**Umsetzung geprüft:** Die Fassung im Programm und die Vergleichsfassung in Python weichen bei 2.660 Lauten um höchstens 0,00015 voneinander ab. Ein kleiner Teil davon liegt als dauerhafter Test in `tests/einheit/lautprobe.json`.

**Falscher Satz gesprochen:** Bei 90 richtigen Kurssätzen galt immer jedes Wort als erkannt. Mit 90 vertauschten Sätzen waren es höchstens 67 % der Wörter, bei 95 % dieser Sätze höchstens 60 %.

## Spracherkennung am PC

Modell: Parakeet TDT 0.6B v3 von NVIDIA, verkleinert (660 MB, CC-BY-4.0). Gemessen mit 125 Aufnahmen aus speechocean762. Die Zahl ist die Wortfehlerrate: falsche, fehlende und erfundene Wörter je 100 gesprochene.

| | alle 125 | gut gesprochen (86) | mittel (27) | schwach (12) |
| --- | --- | --- | --- | --- |
| Parakeet | 25,3 % | 17,9 % | 37,4 % | 46 % |
| Moonshine Base (zum Vergleich) | 33,6 % | 19,3 % | 55,3 % | 77 % |

Bei starkem Akzent wird also fast jedes zweite Wort falsch aufgeschrieben. Darum zeigt die App in Gesprächen den erkannten Text zum Ändern an, und die KI weiß, dass Verhörer vorkommen.

Tempo: 6,4-mal so schnell wie das Gesprochene mit zwei Kernen. Im fertigen Programm waren acht Sätze von 2,0 bis 2,6 Sekunden nach 0,8 bis 1,3 Sekunden erkannt, alle richtig (Linux, vier Kerne). Bis das Modell beim ersten Mal bereit ist, vergehen etwa 9 Sekunden.

Ohne Stille am Ende erfand das Modell manchmal ein Satzende. Mit 0,8 Sekunden angehängter Stille wichen von 40 Kurssätzen 7 statt 12 vom Text ab, meist weil Ziffern statt Zahlwörtern dastanden.

## Vorlesestimme am PC

Modell: Pocket TTS von Kyutai (138 MB, CC-BY-4.0). Vier Testsätze hat die Spracherkennung alle richtig zurückerkannt. Der erste Ton kam nach 0,9 bis 1,8 Sekunden, Sätze von 3,4 bis 4,2 Sekunden waren nach 3,9 bis 5,3 Sekunden fertig (Linux, vier Kerne).

## Tonaufnahmen des Kurses

6.056 Aufnahmen, zusammen 4,34 Stunden, gesprochen von Kokoro-82M (Apache-2.0). Kein Mensch hat sie durchgehört. Geprüft ist:

- **Länge:** Bei allen passt die Dauer zur Zahl der Laute. Keine ist kürzer als 60 % des Erwarteten, also abgeschnitten.
- **Laute:** In 480 zufälligen Aufnahmen ab sieben Lauten hörte das Lautmodell im Mittel 5 % andere Laute als erwartet. Eine Aufnahme wich um 40 % ab („predictable“, der Anfang ist undeutlich).
- **Aussprache nach Wörterbuch:** Eigennamen, Wörter mit zwei Aussprachen und die sechs Wörter ohne Eintrag wurden einzeln durchgesehen. Dabei fielen 27 falsche Aufnahmen auf, etwa „live“ wie in „live music“ im Lautpaar mit „leave“. Sie sind neu gesprochen, die Korrekturen stehen in `werkzeuge/ton.py`.

## Wie der Kurs ansteigt

Mittelwerte je Stufe. „Noch nicht dran“ zählt Wörter aus Dialog und Lesetext, die bis dahin weder in Wortliste, Beispielen und Redemitteln noch in früheren Texten vorkamen. Gebeugte Formen sind nur grob zugeordnet, unregelmäßige wie „fell“ zählen als neu.

| Stufe | Wörter im Lesetext | Wörter je Satz | noch nicht dran |
| --- | --- | --- | --- |
| A1 | 62 | 6,9 | 10,6 % |
| A2 | 112 | 9,2 | 6,2 % |
| B1 | 176 | 10,5 | 4,1 % |
| B2 | 251 | 11,2 | 4,3 % |
| Business | 218 | 10,3 | 2,2 % |

Am höchsten ist der Anteil in der allerersten Lektion mit 24,1 %. Deshalb hat jede Dialogzeile eine Übersetzung, dazu bis B1 jeder Absatz der Lesetexte.

## Standtest

Vier Bereiche: Grammatik und Wortschatz, Hören, Lesen, Schreiben. Je Stufe acht Fragen zur Grammatik (sechs müssen stimmen) und in den anderen Bereichen Blöcke zu vier Aufgaben (drei müssen stimmen). Der Test geht Stufe für Stufe weiter, bis die Grenze gefunden ist.

- Durchgerechnet für alle 216 Kombinationen aus drei unabhängigen Bereichen: Der Test findet bei fehlerfreien Antworten bis zur Grenze jedes Mal die richtige Stufe.
- Länge bei gleichem Können in allen Bereichen: 15, 33, 39, 45, 51 und 42 Antworten (vor A1 bis Business).
- Raten: Bei drei Antworten zur Wahl gelingen mit reinem Raten drei oder mehr von vier in 9 von 81 Fällen (11 %).
- Aufnahmen: Eine Spracherkennung (Moonshine) hat alle 50 gegengehört, 28 von 974 Wörtern wichen ab (2,9 %), meist durch andere Schreibweise wie „90%“.

Die Aufgaben hat eine KI geschrieben. Sie sind nicht an Lernenden mit bekanntem Niveau geeicht. Das Ergebnis ist deshalb eine Orientierung und kein Zeugnis.

## Nicht gemessen

- Klang auf echten Handys, Kopfhörern und Mikrofonen
- Aussprachebewertung mit deutschen Sprechern
- Wie schnell jemand mit diesem Kurs lernt
