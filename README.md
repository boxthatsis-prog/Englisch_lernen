# Englisch-Werkstatt

Englisch lernen von null bis Business English, am PC und am Handy. 60 Lektionen in fünf Stufen erzählen eine durchgehende Geschichte, dazu kommen Wiederholung zur richtigen Zeit, Aussprachetraining und ein KI-Lehrer für Gespräche und Texte.

| Stufe | Danach kannst du |
| --- | --- |
| A1 | einfache Gespräche über dich und deinen Alltag |
| A2 | reisen, einkaufen, Erlebtes erzählen |
| B1 | deine Meinung sagen, Probleme klären, frei erzählen |
| B2 | diskutieren, Zwischentöne verstehen, genau formulieren |
| Business | E-Mails, Besprechungen, Präsentationen, Verhandlungen |

## So lernst du

Der Standtest zeigt für Grammatik, Hören, Lesen und Schreiben, auf welcher Stufe du stehst, und schlägt die passende Lektion vor. Er läuft beim ersten Start oder jederzeit unter „Standtest“ und vergleicht mit früheren Ergebnissen. Wer mag, beginnt ganz vorn. Jede Lektion hat acht Schritte: Wörter, Dialog, Grammatik, Lesen, Aussprache, Sprechen, Schreiben und Abschlusstest. Unter „Heute“ steht immer der nächste sinnvolle Schritt.

- **Verstehen:** Alle Wörter, Sätze und Dialoge sind vertont, britisch und amerikanisch.
- **Sprechen:** Satz nachsprechen, die App markiert unklare Wörter. In Rollenspielen redest du mit der KI.
- **Schreiben:** Übungen mit Erklärung auf Deutsch, eigene Texte korrigiert die KI.
- **Behalten:** Jedes Wort kommt wieder, kurz bevor du es vermutlich vergisst ([FSRS](https://docs.ankiweb.net/faqs/what-spaced-repetition-algorithm.md)). Fehler sammeln sich im Fehlerheft und werden zu neuen Aufgaben.

Ohne KI geht alles außer freien Gesprächen, Textkorrektur und neu geschriebenen Übungen.

## KI-Lehrer einrichten

Modell und Denkaufwand sind überall wählbar, wo die KI arbeitet, auch mitten im Gespräch.

**Am PC mit Abo.** Unter „Lehrer“ öffnet der Reiter „Claude Code“ (Claude-Abo) oder „Codex“ (ChatGPT-Abo) das Originalprogramm des Anbieters in einem Terminal. Es muss installiert und angemeldet sein. Die Englisch-Werkstatt gibt ihm Lernstand und Lektion mit und übernimmt neue Wörter und Fehler zurück. Für Rollenspiel und Korrektur in der App selbst lässt sich ein ChatGPT-Abo mit „Sign in with ChatGPT“ verbinden. Ein Claude-Abo darf die App dort nicht selbst benutzen, das erlaubt Anthropic fremden Programmen nicht ([Regeln](https://code.claude.com/docs/en/legal-and-compliance)). Max, Ultra und Team enthalten aber ein [monatliches API-Guthaben](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers).

**Am Handy mit API-Schlüssel.** Unter „Lehrer“ den Anbieter wählen und den Schlüssel einfügen, zum Beispiel von [platform.claude.com](https://platform.claude.com/settings/keys). Abgerechnet wird nach Verbrauch beim Anbieter, die App zeigt eine Schätzung.

Zur Wahl stehen Claude, ChatGPT, Gemini, Mistral, Ollama und jeder Dienst mit OpenAI-kompatibler Schnittstelle. Voreingestellt ist Claude.

## Installieren

Fertige Pakete liegen unter „Releases“, sobald eine Fassung veröffentlicht ist. Bis dahin hängen sie als „Artifacts“ am letzten grünen Lauf unter „Actions“ (Anmeldung bei GitHub nötig).

- **Windows:** `Englisch-Werkstatt-Installation-….exe`, oder die Fassung ohne Installation. Das Programm hat kein gekauftes Zertifikat. Windows warnt deshalb beim ersten Start: „Weitere Informationen“, dann „Trotzdem ausführen“.
- **Linux:** `.AppImage` ausführbar machen und starten.
- **Samsung und andere Android-Handys (ab Android 8):** `.apk` öffnen und die Installation aus dieser Quelle erlauben. Bei Samsung verhindert das der [Auto Blocker](https://www.samsung.com/us/support/answer/ANS10003636/), solange er eingeschaltet ist. Er steht unter „Einstellungen“, „Sicherheit und Datenschutz“, „Auto Blocker“. Zum Installieren kurz ausschalten und danach wieder einschalten.

## PC und Handy auf demselben Stand

**Automatisch über GitHub.** Der Lernstand liegt mit deinem Passwort verschlüsselt in einem eigenen privaten Repo. Beide Geräte holen und speichern ihn von selbst: beim Öffnen, beim Verlassen und beim Lernen alle fünf Minuten. Ohne Internet lernst du normal weiter. In ein öffentliches Repo schreibt die App nichts.

1. Am PC: „Einstellungen“, „Abgleich und Sicherung“, „Automatischen Abgleich einrichten“. Dort stehen die Schritte mit Links zu GitHub.
2. Am Handy: einmal im WLAN abgleichen. Dabei bekommt es den Zugang verschlüsselt mit. Beim ersten Start führt „Ich lerne schon auf einem anderen Gerät“ dorthin.

Der Zugangsschlüssel gilt höchstens ein Jahr, wenn du die vorgeschlagene Laufzeit nimmst. Danach unter „Schlüssel ändern“ einen neuen eintragen.

**Von Hand** geht es weiterhin im selben WLAN oder über eine Sicherungsdatei.

## Was wohin geht

Der Lernstand bleibt auf dem Gerät, außer du richtest den automatischen Abgleich ein. Es gibt kein Konto, keine Werbung und keine Auswertung.

- Die KI bekommt etwas erst nach deinem Einverständnis: deine Eingaben, dazu Stufe, Ziel und letzte Fehler.
- API-Schlüssel liegen am PC verschlüsselt im Schlüsselspeicher des Systems, am Handy im geschützten Bereich der App.
- Aufnahmen beurteilt dein Gerät selbst. Am PC läuft auch die Spracherkennung auf dem Gerät, nach einmaligem Laden von 660 MB. Am Handy schreibt die Spracherkennung des Systems mit. Sie kann Aufnahmen an Google oder Apple schicken.

## Grenzen

- Die Lektionen hat eine KI geschrieben und in einem zweiten Durchgang gegengelesen. Programme prüfen Aufbau und Lösbarkeit. Eine Lehrkraft hat sie nicht durchgesehen.
- Eine App allein garantiert keine Stufe. Cambridge nennt als Richtwert 500 bis 600 angeleitete Lernstunden bis B2 ([Quelle](https://support.cambridgeenglish.org/hc/en-gb/articles/202838506-Guided-learning-hours)).
- Etwa jeder zweite Aussprachehinweis ist falscher Alarm. Wie gemessen wurde, steht in [docs/messungen.md](docs/messungen.md).

## Selbst bauen

Nötig ist Node.js 24, für Android zusätzlich Java 21 und das Android SDK 37.

```bash
npm ci
npx install-electron
npm run pc            # PC-Programm starten
npm run handy         # Handy-App im Browser
npm test              # Lernkern prüfen
npm run test:web      # Handy-App prüfen
npm run test:pc       # PC-Programm prüfen
npm run paket:win     # oder paket:mac, paket:linux
npm run apk           # Android-App
```

Lektionen liegen als JSON in `inhalte/`, die Regeln dafür in [docs/lektionen-schreiben.md](docs/lektionen-schreiben.md). Nach Änderungen `npm run inhalte` ausführen und mit `werkzeuge/ton.py` die Aufnahmen neu erzeugen.

### Veröffentlichen

Ein Tag wie `v1.0.0` legt ein Release mit allen Paketen an und stellt die Web-App auf GitHub Pages. Vorher in den Einstellungen des Repos unter „Pages“ als Quelle „GitHub Actions“ wählen und in der Umgebung `github-pages` Tags mit `v*` zulassen.

Damit sich die Android-App später aktualisieren lässt, ohne den Lernstand zu verlieren, braucht sie immer denselben Signaturschlüssel. Er gehört als Secret `ENGLISCH_KEYSTORE_BASE64` und `ENGLISCH_KEYSTORE_PASSWORT` ins Repo, der Eintrag im Schlüsselbund heißt `englisch`. Ohne ihn signiert jeder Bau mit einem neuen Testschlüssel, und vor einer neuen Fassung müsste die alte weg. Dann vorher den Lernstand sichern.

## Rechte

Verwendete Software, Modelle und Schriften mit ihren Lizenzen stehen in `LIZENZEN-DRITTER.txt`, die jedem Paket beiliegt.
