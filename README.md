# Lern-Timer v11.3

Stoppuhren und Timer für Notion, mit einer Windows-App für Benachrichtigungen, Alarmton und ein Mini-Fenster, das immer im Vordergrund bleibt.

## Neu in v11.3

- **„0 s“ statt ±5 Sekunden:** setzt die Sekunden des Timers auf 00 – in der oberen Reihe auf die nächste volle Minute auf, in der unteren ab (z.B. 24:37 → 25:00 bzw. 24:00). Bei „Bis Uhrzeit“ ausgeblendet.
- **„Set 25 min“** bei jedem Timer mit „Study“ oder „Lern“ im Namen: setzt ihn auf 00:25:00 (läuft er, läuft er ab 25:00 weiter).
- **Benachrichtigung:** links „Alarm stoppen“, rechts „Pausieren“ (pausiert die ganze Gruppe des Timers).
- **Vorwarnung:** ein leiser Klangschalen-Ton x Minuten vor Ablauf (Timer → Einstellungen → Vorwarnung; Standard 2 Min., „Aus“ möglich).
- **Mini-Fenster:** unten links Start/Pause der Gruppe (nur Symbol). Oben links erscheinen beim Darüberfahren Nummern, mit denen du die Gruppe wechselst.
- **Study/Break-Automatik** (Stoppuhren mit „Study“/„Lern“ bzw. „Break“/„Pause“ im Namen):
  - Study-Stoppuhr stoppt (Pause, „Gruppe pausieren“, „Pausieren“ in der Meldung) → die Zeit wird in den Study Tracker eingetragen (0–44 s ab, ab 45 s auf) und von der Stoppuhr abgezogen, sobald Notion bestätigt. Gleichzeitig startet die Break-Stoppuhr (und der Break-Timer, falls er unbenutzt ist).
  - Study-Stoppuhr startet → die Break-Stoppuhr stoppt, ihre Zeit wird als Pause gespeichert (0–29 s ab, ab 30 s auf) und sie springt auf 0. Der Break-Timer wird zurückgesetzt.
  - „Zurücksetzen“, „In Datenbank“ und „Alle pausieren/starten“ lösen die Automatik nicht aus – so beendest du eine Lernsession, ohne dass eine Pause startet.
- **Break Tracker** in Notion: jeder Study- und Pausen-Abschnitt mit Uhrzeit, Lerntag und Kalenderwoche. „Zählt“ ist angehakt, wenn die Pause zwischen der ersten und letzten Study desselben Lerntags liegt. In „Avg Weekly Study Time“ stehen dazu „Ø Pause/Tag“, „Σ Pause“ und „Study:Pause“. Pausen, die Notion gerade nicht erreichen, warten auf dem Gerät und werden jede Minute nachgetragen.
- **Worker:** neuer Weg `/log`. Den Code von `worker/lern-timer-notion.js` einmal in Cloudflare ersetzen (siehe Abschnitt 6, Schritt 3).

## Neu in v11

- **Gruppen:** Stoppuhr und Timer gehören jetzt als Paar zusammen (Gruppe 1 = Stoppuhr 1 + Timer 1 usw.). Jede Gruppe hat eine eigene Box mit „Gruppe starten/pausieren/fortsetzen“ und „Gruppe zurücksetzen“. „Alle starten“ und „Alle zurücksetzen“ gibt es weiterhin für alles. Neue Gruppen fügst du unten mit „＋ Neue Gruppe“ hinzu.
- **„⤴ In Datenbank“** in jeder Gruppe: trägt die Zeit der Stoppuhr in den Study Tracker in Notion ein (Spalte „Zeit“ von heute, wird zur bisherigen Zeit dazugezählt). Gerundet wird nach deiner Regel: 0–44 Sekunden ab, 45–59 Sekunden auf. Bis 4 Uhr morgens zählt die Zeit noch zum Vortag. Erst wenn Notion den Eintrag bestätigt, werden Stoppuhr und Timer zurückgesetzt – bei einem Fehler geht keine Zeit verloren.
- **Study Tracker in der Windows-App:** heute und diese Woche gelernte Zeit, „Session“ ändern, Minuten von Hand nachtragen – ohne Notion zu öffnen.
- **Timer „Bis Uhrzeit“:** Im Timer zwischen „Dauer“ und „Bis Uhrzeit“ wählen. Über der Uhrzeit „Punkt 1–4“ (nächste volle Stunde ab jetzt, also um 14:39 Punkt 1 = 15:00, Punkt 2 = 16:00 …). Die +/− Knöpfe unter der Anzeige verschieben die Uhrzeit. Die Uhrzeit lässt sich in 5-Minuten-Schritten eingeben. Ist sie erreicht, zählt der Timer rot ins Minus weiter. „Zurücksetzen“ setzt die Uhrzeit auf jetzt.
- **±5 Sekunden:** kleiner, etwas hellerer Knopf ganz links in den +/− Reihen des Timers.
- **Benachrichtigung:** „Alarm stoppen“ und „Stoppen und Notion öffnen“ statt „Noch 5 Min.“.
- **„Windows-App öffnen und verbinden“** steht im Notion-Widget jetzt direkt unter „Alle starten / Alle zurücksetzen“.
- **Mini-Fenster pro Gruppe:** Knopf ⧉ in jeder Gruppe der Windows-App. Es zeigt nur die Zahlen, den Namen klein darüber. Fährst du mit der Maus darüber, kannst du zwischen Beide / Stoppuhr / Timer wählen. Klingelt der Timer, stoppt ein Klick auf seine Zeit den Alarm. (Browser erlauben nur ein Mini-Fenster gleichzeitig – ⧉ einer anderen Gruppe wechselt die Gruppe.)
- **„Rückgängig“-Meldung** bleibt nur 2 Sekunden, solange die Maus nicht darauf ist.
- **Reizarme Klänge:** Alarme „Sanfte Marimba“, „Kalimba“, „Tiefer Gong“ und „Atemton“ – sie beginnen leise und werden über 25 Sekunden lauter. Für Stoppuhren „Braunes Rauschen“ und „Ventilator“ – gleichmässig, ohne einzelne Töne.

## Was v10 schon konnte

- **Beliebig viele Stoppuhren und Timer.** Jede Karte lässt sich einklappen und zeigt dann die Zeit in der Kopfzeile.
- **Überzeit:** Ein abgelaufener Timer zählt rot ins Minus weiter (z.B. −00:03:12).
- **Nichts geht verloren:** Uhren laufen über absolute Zeitstempel. Neuladen von Notion, ein Absturz oder ein Neustart unterbrechen sie nicht. Jede Änderung wird sofort an drei Orten gespeichert: im Notion-Widget, in der Windows-App und in Firebase.
- **Beide Seiten bedienen alles:** Notion und Windows-App haben dieselbe Oberfläche. Änderungen erscheinen in Echtzeit auf der anderen Seite.
- **Echter Verbindungsstatus:** „geöffnet“ heisst wirklich geöffnet. Schliesst du die Windows-App, zeigt Notion das nach wenigen Sekunden an (bei einem Absturz spätestens nach etwa einer Minute).
- **Windows-Benachrichtigung** beim Ablauf, bleibt sichtbar, bis du sie wegklickst.
- **Mini-Fenster (Bild-in-Bild)** in der Windows-App: zeigt die laufenden Uhren gross, mit Fortschrittsbalken, und bleibt über allen anderen Fenstern.
- **Alarm stoppen auf einer Seite stoppt ihn überall.** In Notion klingelt der Alarm standardmässig nur, wenn die Windows-App geschlossen ist, damit es nicht doppelt läutet.
- **Rückgängig** nach Löschen und Zurücksetzen (9 Sekunden lang).
- Alle Klänge aus v9 (6 Alarmklänge, 6 Hintergrundklänge für Stoppuhren) und Alarmdauer 30 s / 1 min / 3 min / bis Stopp.
- Uhren aus v9 werden beim ersten Start automatisch übernommen, ebenso der bisherige Verbindungscode.

## Einrichtung

### 1. Firebase-Datenbank anlegen (einmalig, ca. 10 Minuten, kostenlos)

Die Bezeichnungen in der Firebase-Konsole können leicht abweichen.

1. <https://console.firebase.google.com> öffnen und mit deinem Google-Konto anmelden.
2. **Projekt erstellen**, Name z.B. `lern-timer`. Google Analytics kannst du ausschalten.
3. Im Menü links unter **Build/Erstellen** → **Realtime Database** → **Datenbank erstellen**.
4. Standort **Belgien (europe-west1)** wählen → **Im gesperrten Modus starten**.
5. Reiter **Regeln**: den ganzen Inhalt durch den Inhalt von `firebase-rules.json` ersetzen → **Veröffentlichen**.
6. Reiter **Daten**: Oben steht die Adresse der Datenbank, z.B.
   `https://lern-timer-1a2b3-default-rtdb.europe-west1.firebasedatabase.app`. Kopieren.

Der kostenlose Spark-Plan braucht kein Zahlungsmittel. Eine „Web-App“ musst du in Firebase nicht registrieren.

### 2. Dateien auf GitHub hochladen

1. Im Repository `Timer-Stoppuhr-Message` auf **Add file → Upload files** klicken, alle Dateien aus diesem Ordner hineinziehen und committen. Gleichnamige Dateien werden ersetzt.
2. Die alten Dateien `widget.css` und `companion.css` werden nicht mehr gebraucht. Du kannst sie löschen, sie stören aber auch nicht.
3. `config.js` ist bereits mit deiner Datenbank (`lern-timer`) ausgefüllt. Nur falls du einmal eine andere Datenbank verwendest: `config.js` auf GitHub öffnen → Stift-Symbol → die Adresse zwischen die Anführungszeichen setzen:
   ```js
   export const FIREBASE_DATABASE_URL = "https://lern-timer-1a2b3-default-rtdb.europe-west1.firebasedatabase.app";
   ```
   → **Commit changes**.
4. GitHub Pages braucht danach ein paar Minuten, bis die neue Version online ist.

### 3. Notion

1. Das Widget wie bisher einbetten: `https://video5freakr-coder.github.io/Timer-Stoppuhr-Message/`
2. Unten im Widget **Windows-App** aufklappen. Bei „Server (Firebase)“ sollte jetzt **verbunden** stehen.
3. Empfohlen: Den **Embed-Link mit Code** kopieren, in Notion einen neuen Embed-Block damit anlegen und den alten löschen. Dann bleibt die Verbindung auch bestehen, wenn Notion seinen Speicher leert.

### 4. Windows-App

1. Im Notion-Widget auf **Windows-App öffnen und verbinden** klicken. Die App übernimmt den Code automatisch.
2. In Edge über **Installieren** oben rechts (oder Edge-Menü → Apps → „Diese Website als App installieren“) als App installieren.
3. **Benachrichtigungen und Töne** aufklappen → Haken bei „Windows-Benachrichtigung“ setzen → in Edge erlauben → **Test-Benachrichtigung senden**.
4. Damit keine Meldung verloren geht:
   - `edge://apps` → Lern-Timer → automatischen Start bei der Windows-Anmeldung einschalten.
   - Edge-Einstellungen → System und Leistung → bei den Ausnahmen für schlafende Tabs `video5freakr-coder.github.io` eintragen.
   - „Nicht stören“ in Windows unterdrückt Meldungen. Beim Lernen ausschalten oder Edge als Ausnahme zulassen.
5. Erscheint in der App der rote Hinweis „Klicke einmal hier hinein …“, einmal in die App klicken, dann darf sie Töne abspielen.

Hattest du die alte Begleit-App aus dem Repository `notion-timer-widget` installiert, deinstalliere sie und installiere die neue aus `Timer-Stoppuhr-Message`.

### 5. Mini-Fenster

In der Windows-App oben auf **⧉ Mini-Fenster** klicken. Das kleine Fenster zeigt die laufenden Uhren (der nächste ablaufende Timer gross oben) und bleibt über allen Fenstern, auch wenn die App minimiert ist. Grösse und Position kannst du mit der Maus ändern. Aus einem Notion-Embed heraus erlauben Browser kein solches Fenster, deshalb gibt es das Mini-Fenster nur in der Windows-App.

### 6. Notion-Anbindung (für „In Datenbank“ und den Study Tracker, einmalig ca. 10 Minuten, kostenlos)

Der Browser darf aus Sicherheitsgründen nicht direkt mit Notion sprechen. Dafür gibt es einen kleinen Cloudflare Worker – wie bei deinen Notion-Erinnerungen.

1. **Notion-Schlüssel:** <https://www.notion.so/profile/integrations> → **Neue Integration** → Name `Lern-Timer`, Typ „Intern“ → speichern → **Internal Integration Secret** kopieren. (Du kannst auch die Integration deiner Notion-Erinnerungen weiterverwenden.)
2. **Zugriff geben:** In Notion die Seite **Study** öffnen → oben rechts **•••** → **Verbindungen** → die Integration hinzufügen. Damit darf sie den Study Tracker lesen und schreiben.
3. **Worker anlegen:** <https://dash.cloudflare.com> → **Workers & Pages** → **Erstellen** → **Worker** → Name `lern-timer-notion` → **Deploy** → **Code bearbeiten** → den ganzen Inhalt von `worker/lern-timer-notion.js` hineinkopieren → **Deploy**.
4. **Geheimnisse eintragen:** Im Worker → **Settings** → **Variables and Secrets** → **Add**:
   - `NOTION_TOKEN` (Typ Secret) = der Schlüssel aus Schritt 1
   - `ROOM_CODE` (Typ Secret) = dein Verbindungscode (Windows-App → „Verbindung“ → Kopieren)
5. **Adresse eintragen:** Die Worker-Adresse (z.B. `https://lern-timer-notion.video5freakr.workers.dev`) auf GitHub in `config.js` bei `NOTION_WORKER_URL` zwischen die Anführungszeichen setzen → **Commit changes**.
6. Testen: Windows-App → **Study Tracker (Notion)** aufklappen. Steht dort deine heutige Zeit, funktioniert alles.

Ändert sich einmal dein Verbindungscode, musst du `ROOM_CODE` im Worker ebenfalls ändern.

## Wichtig zu wissen

- Die Windows-App muss **geöffnet** sein (minimiert reicht), damit sie Benachrichtigungen zeigen kann.
- Der **Verbindungscode** ist der Schlüssel zu deinen Uhren. Wer ihn kennt, kann sie sehen und steuern. Teile den Embed-Link mit Code nicht öffentlich. Die Firebase-Adresse in `config.js` ist dagegen unbedenklich.
- Ohne Eintrag in `config.js` funktioniert alles lokal, nur ohne Synchronisierung.

## Künftige Updates

Bei jeder neuen Version die Dateien wieder hochladen. Die Versionsnummer steckt in den Dateiverweisen (`?v=11.3.0`), damit Browser nicht mit alten Dateien weiterarbeiten. Die Notion-URL musst du nicht mehr ändern. `config.js` beim Hochladen nicht überschreiben (oder danach die Adressen wieder eintragen). **Ausnahme v11:** `config.js` hat neue Zeilen für Notion. Lade sie einmal mit hoch – die Firebase-Adresse ist darin schon eingetragen.

## Statusanzeigen

| Anzeige | Bedeutung |
|---|---|
| Server **verbunden** | Firebase erreichbar, Änderungen werden synchronisiert. |
| Server **getrennt** | Kein Internet. Die Uhren laufen trotzdem weiter, Änderungen werden nachgeliefert. |
| Server **Zugriff verweigert** | Die Regeln aus `firebase-rules.json` sind nicht veröffentlicht. |
| Server **nicht eingerichtet** | `config.js` ist leer. |
| Windows-App **geöffnet** | Die App läuft und wird dich benachrichtigen. |
| Windows-App **geschlossen · zuletzt 14:32** | Die App ist zu. Es kommt keine Windows-Meldung, Notion übernimmt den Alarmton. |

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html`, `widget.js` | Notion-Widget |
| `companion.html`, `companion.js` | Windows-App |
| `core.js` | Logik der Uhren (Zeit, Überzeit, Zusammenführen) |
| `app.js` | Speichern, Synchronisieren, Aktionen |
| `sync.js` | Verbindung zu Firebase |
| `ui.js`, `styles.css`, `shared-ui.js` | Oberfläche |
| `runtime.js` | Ablauf-Überwachung und Klänge |
| `sounds.js` | Alle Klänge |
| `pip.js` | Mini-Fenster |
| `notion.js` | Verbindung zum Notion-Worker |
| `flow.js` | Study/Break-Automatik: trägt gestoppte Zeiten ein, Warteschlange für den Break Tracker |
| `chart.html` | Balkendiagramm „Ø Lernzeit pro Tag“ für Notion (Embed mit `?room=…`) |
| `worker/lern-timer-notion.js` | Cloudflare Worker (wird in Cloudflare eingefügt, nicht auf GitHub gebraucht) |
| `sw.js`, `manifest.webmanifest`, Icons | Installierbare App, Offline-Start, Benachrichtigungs-Knöpfe |
| `config.js` | Deine Firebase-Adresse |
| `firebase-rules.json` | Sicherheitsregeln für Firebase |
