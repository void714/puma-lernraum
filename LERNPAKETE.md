# Private Lernpakete ab PuMa 0.13.0

Die App bleibt statisch und lokal. Python und Playwright werden nur für die technische Prüfung benötigt. Originale, Antworten, Backups, Prüfausgaben und private Testprofile außerhalb des Git-Verzeichnisses aufbewahren. Die lokale Prüfung ersetzt keine fachliche Abnahme durch Work.

## Lieferumfang von Work

- ZIP mit `PuMa-Lernpaket-10.json` im Stamm oder bisheriges JSON. UTF-8, ZIP Store oder Deflate, eindeutige relative Pfade, keine Verschlüsselung. Originale dürfen separat in den bisherigen Start-, Fach- und Teilarchiven kommen. Mehrere gleichzeitig ausgewählte Dateien bilden einen Import. Teilarchive bleiben einzeln nachladbar.
- Bestehendes Objekt mit `subjects[Fach][Vorlesung]` und den Stringlisten `original`, `goodnotes`, `questions`, gegebenenfalls `sources`. Namen und Reihenfolge bestehender Fragen erhalten. Die Identität einer Vorlesung ist der exakte Schlüssel `Fach / Vorlesung`. Änderungen an Schlüsseln erfordern eine separate Migration.
- `extra.contentRevision` bleibt der String `"10"`, `extra.oralVersion` die Zahl 9. `cards`, `guides`, `pilots` und vorhandene `depth` weiterführen. Den vollständigen Guide-Bestand liefern. Für neue Bestände eine neue `edition` vergeben. Die Bestandsprüfungen für 10e erwarten 73 Zuordnungen, 182 mündliche Fragen und bei ZIP 38 PDF-Dateien. Diese Zahlen sind vor dem Release mit den echten Daten zu bestätigen.
- `extra.guides[Schlüssel].oral` enthält je Frage mindestens nichtleere Strings für `q`, `answer`, `ref`, `probe` und `terms`. In `ref` je Frage Dateiname und Fundstelle angeben. `evidence` enthält nachvollziehbare Auszüge. Offizielle Aussagen, Mitschrift und KI-Vorschlag kenntlich machen. Work prüft jede Zuordnung, auch bei Abbildungen. Der Prüfer erkennt keine semantisch falschen Zitate. Neue fachliche Zusatzfelder fließen nicht automatisch in den Lernauftrag ein.

### Einzige Ergänzung für neue Quellenfreigaben

Im Guide steht zusätzlich `sourcePaths`. Schematisches Beispiel mit künstlichen Werten, keine gültige Freigabe.

```json
{
  "path": "Beispiel.pdf",
  "page": 2,
  "sourcePaths": [
    {"path":"Beispiel.pdf","pages":"2–4, 7","sha256":"0000000000000000000000000000000000000000000000000000000000000000"},
    {"path":"Anlage.pdf","pages":"1","sha256":"1111111111111111111111111111111111111111111111111111111111111111"}
  ]
}
```

Der erste Eintrag entspricht `path`. Jeder Pfad ist relativ zum Fach und muss in `original` oder `goodnotes` dieser Einheit stehen. Keine gleichnamigen Quelldateien innerhalb einer Liste. Seiten oder Folien ab 1, physische PDF-Seiten verwenden. SHA-256 der unveränderten Dateibytes als 64 kleine Hexzeichen. Eine andere Reihenfolge in `original` verändert die Zuordnung nicht.

Die App übernimmt keine Freigaben aus dem privaten Paket. Bestandsregeln der Editionen 10b bis 10e bleiben für eindeutige, passende Einzelquellen erhalten. Sie verwenden historische CRC-Prüfwerte zur Erkennung von Abweichungen und bieten keinen Herkunftsnachweis. Nicht bestätigte Mehrquellenregeln mit Listenpositionen, unbekannte Editionen ohne Freigabe und fehlende Auszüge sperren die Übergabe. Das Lesen lokaler Materialien und die Selbstkontrolle bleiben möglich. Der Lernauftrag enthält Auszüge, keine PDF-Anhänge. Die Originaldatei muss für den bereits freigegebenen Auszug beim Lernen nicht mehr lokal vorhanden sein.

## Lokale Prüfung

Python 3 mit installiertem Playwright und Chromium im Suchpfad oder Playwright-Browser verwenden. Einmalig bei Bedarf in einer virtuellen Umgebung installieren.

```sh
python -m pip install playwright
python -m playwright install chromium
python tools/check.py /privat/Paket.zip /privat/Originalteile/*.zip
python tests/regression.py
```

Optional mit installiertem Playwright WebKit `python tests/regression.py webkit` oder `python tools/check.py --engine webkit /privat/Paket.zip`. Die Regression benötigt Git-Zugriff auf den lokalen Commit 7d0b828. WebKit am Rechner ist kein iPad-Test.

Das Werkzeug startet ein frisches Browserprofil und einen lokalen Server mit einer festen Liste öffentlicher App-Dateien. Es liest die ausgewählten privaten Dateien im Browser ohne Upload. Die Ausgabe kann private Namen enthalten. Nur lokal ansehen.

- Exit 0 bedeutet, dass die geprüften Zuordnungen freigegeben sind und bei der technischen Prüfung kein Fehler gefunden wurde.
- Exit 1 bedeutet offene Befunde oder Kandidaten. Exit 2 bedeutet Abbruch, etwa bei ungültigem Import.
- `issues` vor der Freigabe bearbeiten. Geprüft werden die referenzierten Tutorquellen, Literatur, PDF-Seitengrenzen, Anzahl der PPTX-Foliendateien, vorhandene Teilarchive, lokale Podcastdateien und unterstützte Linkformen. Unreferenzierte Dateien, fachliche Richtigkeit, tatsächliche externe Wiedergabe und die Anzeigereihenfolge von Office-Folien sind nicht bestätigt.
- `candidates` sind SHA-256-Prüfwerte der vorgeschlagenen Bindungen. Erst nach fachlicher Abnahme, Abgleich mit den unabhängig bezogenen Originalen und technischer Kontrolle darf die Betreuung die geprüften Werte in `sourceApprovals` in `approvals.js` als Schlüssel mit Wert `true` ergänzen. Keine automatische Übernahme. Neue Literaturdateien benötigen zusätzlich überprüfte SHA-256-Werte für normalisierten vollständigen Pfad und Datei in der öffentlichen Dateiprüftabelle. Danach erneut prüfen. Keine privaten Pfade oder Inhalte einchecken.
- Bei jeder Änderung der App oder der Prüftabellen Versionsnummern in HTML, App und Service Worker gemeinsam erhöhen. Alle App-Fenster nach abgeschlossener Installation schließen und wieder öffnen. Online und offline prüfen.

## Schutz und Rücknahme

Vor einem Gerätewechsel die JSON-Sicherung und alle Originalarchive privat aufbewahren. Die Sicherung enthält keine Binärdateien. Ein temporäres Journal schützt den Wechsel zwischen localStorage und IndexedDB. Bei einem Abbruch die App neu öffnen. Keine Websitedaten löschen. In den Einstellungen lässt sich der letzte erfolgreiche Import zurücknehmen, solange seither kein anderer Lernstand gespeichert wurde. Die Rücknahme benötigt zusätzlichen lokalen Speicher. Bei Speichermangel können geprüfte Literatur-PDFs nach ausdrücklicher Bestätigung nur für den aktuellen Tab bereitstehen.

Alte Lernverläufe bleiben erhalten. Geänderte Inhalte oder eine neue Gesprächskennung machen ausstehende Bewertungen ungültig. Eine gültige Antwort braucht die aktuelle id und runde, sechs ganze werte von 0 bis 3 sowie feedback und luecke. Vor dem App-Update laufende Gespräche abschließen. Beim Wechsel zu ChatGPT den Auftrag selbst einfügen. Manuelles Kopieren und Einfügen bleibt bei eingeschränkter Zwischenablage verfügbar.

## Individuelle Hilfen ab 0.13.1

Das bisherige optionale Feld `extra.fachhilfe20261220.questions` bleibt erhalten. Das Objekt verwendet die gleichen Schlüssel wie `extra.guides`. Zu jeder mündlichen Leitfrage gehört bei vorhandenem Nachtrag genau ein Eintrag mit sechs nichtleeren Strings.

| Feld | Inhalt |
|---|---|
| question | Exakter Text von oral.q innerhalb derselben Vorlesung |
| focus | Individueller Schwerpunkt |
| followUp | Rückfrage für den Lernpartner |
| reference | Fundstelle für den Vergleich |
| answer | Von Work gelieferte Vergleichsantwort |
| scope | KI-Lernhilfe, Notiz oder Lernziel |

Die Reihenfolge der Hilfeeinträge ist beliebig. Fehlende, mehrdeutige oder fremde Zuordnungen stoppen den Import. Für eine KI-Lernhilfe ersetzen answer, reference und followUp im Lernauftrag die bisherigen Werte für answer, ref und probe. Die privaten Quelldaten bleiben unverändert. Notizen gehen ohne Musterantwort in das Gespräch ein. Lernziele erfordern die Markierung limited und erlauben keine Bewertung. Das Nachtragsfeld darf bei einer Aktualisierung nicht stillschweigend entfallen. Die bekannte Basisversion ohne Nachtrag bleibt separat importierbar. Ein unveränderter älterer Stand derselben Edition entfernt eingelesene Hilfen nicht.

Für 10e werden sowohl die Zuordnung der Guide-Daten als auch die sortierten Hilfen durch eigene SHA-256-Werte bestätigt. Zusätzliche Quellen sind mit normalisierten vollständigen Pfadprüfwerten hinterlegt. Die Suchreihenfolge der Dateien ist unerheblich. Bei neuen Editionen deckt der freizugebende Prüfwert aus fullBinding auch alle zugeordneten Hilfen ab. Ursprüngliche 10e-Regeln mit Positionsnummern dienen nicht mehr der Auflösung.

Der Paketprüfer erzeugt in einem eigenen Profil alle zulässigen Lernaufträge und vergleicht sie lokal mit den Eingaben. allQuestions zählt auch eingeschränkte Leitfragen, questions nur solche für reguläre Gespräche. handoffs zählt die erzeugten Gesprächsaufträge. aidCount umfasst auch notes und targets. missing zählt fehlende Pfade einmalig. readingHintsWithoutFile und externalUnchecked kennzeichnen Grenzen der Abnahme. Eine erfolgreiche Prüfung bestätigt keine didaktische Richtigkeit und keine externe Wiedergabe.

### Bewertungsrückgabe und Wiederholung

Der Lernpartner kann zusätzlich `"offeneFragen": [2, 4]` zurückgeben. Die Nummern entsprechen dem Feld nr der tatsächlich übergebenen Leitfragen und beginnen mit 1. Ohne diese Angabe bleibt der bisherige Ablauf aktiv. Nur ganze, eindeutige Nummern aus der aktiven Runde sind zulässig.

Bei einer Teillücke fragt der nächste Lernauftrag am Folgetag nur die genannten Punkte ab. Ein erfolgreicher Teilabruf erhöht die Stufe der gesamten Vorlesung nicht. Nach zwei Tagen folgt ein vollständiger Abruf, vorbehaltlich der Prüfungstermine. Bei geänderten Inhalten werden frühere Nummern nicht übernommen. Die manuelle Selbstkontrolle bleibt für die ganze Vorlesung verfügbar.

### Kurzer Gerätecheck nach gesonderter Freigabe

1. Im bisherigen Browserprofil eine Sicherung exportieren. Nach dem Update eine bekannte Notiz kontrollieren und eine Original-PDF separat öffnen.
2. Ein Gespräch mit mehreren Leitfragen starten, den Auftrag in ChatGPT einfügen und das Ergebnis über „Heute“ zurückholen. Die Vorschau vor der Übernahme prüfen.
3. Nach abgeschlossener Installation alle Lernraumfenster schließen. Im Flugmodus erneut öffnen und Version, Notiz und nächsten Abruf prüfen. Keine Websitedaten löschen.

## Teststand 0.14.1

Für Work bleibt das bisherige Format erhalten. Bei edition 10f benötigt jeder Guide sourcePaths mit Fach-relativem path und pages. Querverweise bleiben im selben Fach. oralContext gehört an den Guide, probeAnswer an die jeweilige mündliche Frage. Änderungen an diesen Feldern erfordern eine erneute technische Freigabe. Die Originaldateien von 10f samt Quellenverzeichnis stehen für den Abgleich noch aus. Beispieltests sind keine inhaltliche Freigabe.

Optional gruppiert extra.accountingFolders Material ohne zusätzliche Lerneinheiten. Beispiel mit erfundenem Pfad

    [{"title":"Unit 01","files":[{"role":"Foliensatz","path":"Unit 01/Test.pdf","pages":"3–5"}]}]

Zulässig sind registrierte Buchführungsdateien mit den Rollen Original, Foliensatz, GoodNotes, Aufgabe, Lösung oder Literatur. Originalseiten zählen ab 1. Für zugehörige Medien den Titel der passenden Vorlesung verwenden und extra.depth beibehalten. Lösungen separat kennzeichnen.

### GoodNotes als Ergänzung

ZIP mit Aenderungen.json im Stamm und den darin genannten PDFs, maximal 60 Einträge und 110 Millionen entpackte PDF-Bytes. Beispiel mit Platzhalter für die 64 kleinen Hexzeichen des SHA-256 der PDF-Datei

    {"kind":"puma-notes1","entries":[{"id":"probe-1","lesson":"Marketing / 01 Test","title":"Notiz","path":"Neu.pdf","sha256":"…","previous":null}]}

Die ID bleibt dauerhaft bei derselben Vorlesung. Für eine Revision previous auf den bisherigen SHA-256 setzen. Frühere Fassungen bleiben erhalten. Ergänzungen ersetzen keine freigegebenen Originalquellen. Den Seitenvergleich übernimmt Work.

### Planung und Darstellung

Heute und Lernplan verwenden calendarPlan. Prognosen schreiben keine Erledigungen. Angaben in extra.week sind Minuten ab Sonntag. Datumsbezogene Budgets haben Vorrang. Prüfungstermine und vorläufige Angaben in extra.dates aktuell halten. Die Prognose nimmt erfolgreiche Abrufe an und zeigt Kapazitätsengpässe.

Neue Ansichten verwenden die Variablen in style.css, box, row, primary und die zentrale Fachpalette tint aus calendar.js. Status immer zusätzlich als Text darstellen. Die Navigation bleibt unverändert.

Regressionen mit python tests/regression.py und python tests/schedule.py ausführen. Für einen installierten Playwright-WebKit jeweils webkit anhängen. Der zweite Lauf prüft auch vier Bildschirmbreiten. Eine Geräteabnahme bleibt erforderlich.
