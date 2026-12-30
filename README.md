# Haushaltsbuch Birkenstock

[App öffnen](https://bojakb.github.io/Haushaltsbuch/) · Version 51

Die App berechnet Monats- und Jahresergebnisse für zwei getrennte Konten. Sie läuft als statische Web-App auf GitHub Pages. Für den Betrieb sind weder ein ChatGPT-Konto noch Bankzugangsdaten erforderlich.

## Auf dem iPhone

1. Die App in Safari öffnen und über „Teilen“ zum Home-Bildschirm hinzufügen.
2. Die installierte App starten. Über „Import +“ CSV-Dateien oder PDFs mit Text von DKB oder Sparkasse auswählen. Bei einer neuen Kontokennung die Zuordnung bestätigen. Die Vorschau vor dem Import prüfen.
3. Vor Updates und Gerätewechseln unter Einstellungen ein Backup erstellen und in „Dateien“ sichern. Dort prüfen, ob die Datei vorhanden ist. Die App erfasst nur den Downloadstart.
4. Zum Umzug die App auf dem neuen Gerät installieren und dort die Sicherung unter Einstellungen wiederherstellen. Die Wiederherstellung ersetzt nach Bestätigung beide lokalen Konten. Das alte Gerät erst nach Kontrolle der Daten löschen.

**Datenschutz** — Die App verarbeitet die Dateien im Browser. Buchungen liegen im lokalen Browserspeicher. Es gibt keine automatische Synchronisierung. Ein anderer Browser, ein anderer Web-Ursprung oder die installierte App können getrennte Datenbestände haben. Löschen von Websitedaten oder Speicherbereinigung kann Daten entfernen. Aktuelle .hbb-Backups sind unverschlüsselt. Sie enthalten sensible Daten einschließlich Verwendungszwecken. Kontoauszüge, Backups und echte Testdaten gehören niemals ins öffentliche Repository.

## Lokal weiterentwickeln

Für die App selbst gibt es keinen Build-Schritt. Im Terminal ausführen und anschließend http://localhost:3000/ öffnen.

~~~sh
git clone https://github.com/BojakB/Haushaltsbuch.git
cd Haushaltsbuch
python3 -m http.server 3000 --bind 127.0.0.1
~~~

Für Tests ein separates Browserprofil mit erfundenen Daten verwenden. Bei veralteter Anzeige den Service Worker im Testprofil prüfen. Die Live-App hat einen eigenen Speicher.

| Datei | Aufgabe |
| --- | --- |
| index.html | Layout, CSV-Parser, Kategorien, Lernregeln, Monatszuordnung, Bilanz und Diagramme |
| statements.js | PDF-Texterkennung anhand der Seitenpositionen, Mehrfachimport und Abgleich von CSV und PDF |
| manage.js | Importverwaltung, Fixkosten, Erstattungszuordnung und Speichern geänderter Buchungen |
| backup.js | Backup, Wiederherstellung, eigene Kategorien und Updateprüfung |
| sw.js, app.webmanifest | Offline-Cache und Installation |
| pdf/ | Lokale PDF.js-Bibliothek mit Worker und Lizenz |
| tests/regression.cjs | Manuell gestarteter Browsertest mit synthetischen Buchungen |

Die Skripte teilen sich globale Variablen. Beim Umbau die Ladereihenfolge beibehalten. PDF.js wird beim Lesen eines PDFs nachgeladen. Scans ohne Textschicht und abweichende Banklayouts sind nicht zuverlässig lesbar.

## Datenmodell und Rechenregeln

- localStorage enthält unter `monatsblick` ein JSON-Array. Pro Buchung stehen `a` für Privat (0) oder Gemeinsam (1), `d` für das ISO-Datum, `v` für ganze Cent mit Vorzeichen und `c` für den Kategorieindex. `key` enthält Buchungsdetails mit Verwendungszweck und einem Zähler für gleiche Buchungen. Dieses Format bei Migrationen erhalten.
- `customCategories` ergänzt die eingebauten Kategorien. Deren Reihenfolge ist Teil des Speicherformats. Beim Ändern auch Erstattungsmodi, vorhandene Buchungen und ältere Backups berücksichtigen. Index 5 bleibt für frühere Umbuchungen reserviert.
- `treatment` bestimmt die Verrechnung. Manuelle Entscheidungen haben Vorrang. `budgetMonth` berücksichtigt die Gehaltsregel und Monatsangaben bei ETF-Überweisungen. `report` verrechnet Erstattungen mit der jeweiligen Ausgabe. Ein Überschuss erhöht die Bilanz. Ausgeschlossene Buchungen werden vor der Berechnung herausgefiltert.
- Trade Republic (Index 15) ist bilanzneutral. Guthabenänderung = Überweisungen minus Rücküberweisungen minus ETF-Anlage minus Altersvorsorgedepot. Die Anlagebeträge stehen unter `invested.Konto.Jahr.Monat` und `pension.Konto.Jahr.Monat`. Negative Guthabenänderungen sind zulässig.
- Version 51 prüft Duplikate je Konto und unterscheidet Verkaufsangaben von Erstattungen. Unbekannte Kontokennungen einmal zuordnen. Früher übersprungene Buchungen werden erst bei erneutem Import geprüft. Bei Änderungen der Verrechnung übernimmt die App die neue Auswahl erst nach erfolgreichem Speichern.
- Für Änderungen Kopien der Buchungen an `commitRows` übergeben. `storeValue` prüft den gespeicherten Stand gegen `baseline`. Bei Konflikten neu laden. Neue dauerhafte Einstellungen auch in `owned` und `validate` in backup.js berücksichtigen.

## Manuell testen und veröffentlichen

In einer Linux-Entwicklungsumgebung mit Node.js, npm und Chromium unter /usr/bin/chromium ausführen. Für einen anderen Browserpfad die Umgebungsvariable CHROMIUM_PATH setzen.

~~~sh
npm install --prefix /tmp/hbb-tools playwright
NODE_PATH=/tmp/hbb-tools/node_modules node tests/regression.cjs
~~~

Bei Erfolg erscheint `Regression checks passed`. Der Test prüft unter anderem Kontotrennung, Überschneidungen, Erstattungen, Gehaltswechsel, Trade Republic und einen simulierten Schreibfehler. Er blockiert Service Worker. Zusätzlich mit synthetischen Auszügen den tatsächlichen Dateiimport, Fixkosten, Backup-Rundlauf, Offline-Start und Update auf dem iPhone prüfen.

1. Vor einer neuen App-Version Versionshinweis in index.html und Cache-Version in sw.js gemeinsam erhöhen. Neue Offline-Dateien in die Liste dort aufnehmen. Alle Pfade relativ zum Projektverzeichnis halten.
2. Tests manuell starten, Änderungen mit git diff und git status prüfen und nur beabsichtigte Dateien committen. Es gibt keine automatische Testsperre vor der Veröffentlichung.
3. Nach Freigabe den geprüften Commit auf main pushen. Anschließend die ausgelieferte Startseite und sw.js auf GitHub Pages mit dem Commit vergleichen. In der installierten App unter Einstellungen „Updates prüfen“ wählen.
4. Für eine Rückkehr zu einem älteren Stand zuerst die Daten sichern und die Speicherkompatibilität prüfen. Die betreffende Änderung mit git revert in einem neuen Commit zurücknehmen, eine neue Cache-Version vergeben und erneut testen. Git stellt keine lokalen Finanzdaten wieder her.
