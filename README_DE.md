# Print Cost & Profit
## Kostenrechner für 3D-Druck, Inventar und Druckerverwaltung

**Windows Desktop: 2.1.0 | Linux: 2.1.0**  
Entwicklerin: Beatriz Toro Martin

Offizielles Repository: https://github.com/nilose2014/PrintCostProfit  
Alle Releases: https://github.com/nilose2014/PrintCostProfit/releases

## 1. Downloads

Laden Sie die Software ausschließlich aus den offiziellen GitHub-Releases herunter.

### Windows 10 / 11 — Version 2.1.0

**Installer-ZIP:** `PrintCostProfit-Setup-v2.1.0.exe`  
[Windows-2.1.0-Release](https://github.com/nilose2014/PrintCostProfit/releases)

1. Laden Sie das ZIP herunter und wählen Sie **Alle extrahieren**.
2. Öffnen Sie den entpackten Ordner.
3. Starten Sie `PrintCostProfit-Setup-v2.1.0.exe` und folgen Sie dem Assistenten.

**Portable ZIP:** `PrintCostProfit-Portable-v2.1.0.zip`  
[Windows-2.1.0-Release](https://github.com/nilose2014/PrintCostProfit/releases)

1. Laden Sie das ZIP herunter und entpacken Sie es in einen dauerhaften Ordner.
2. Starten Sie `PrintCostProfit-Portable.exe` aus dem entpackten Ordner.

Starten Sie keine Datei direkt aus dem ZIP. Bewahren Sie alle entpackten Anwendungsdateien zusammen auf.

### Linux — Version 2.1.0

[Linux-2.1.0-Release](https://github.com/nilose2014/PrintCostProfit/releases)

**Debian / Ubuntu:** `PrintCostProfit-2.1.0-amd64.deb`  
[.deb herunterladen](https://github.com/nilose2014/PrintCostProfit/releases)

```bash
sudo apt install ./PrintCostProfit-2.1.0-amd64.deb
```

Alternativ doppelklicken Sie auf die `.deb`-Datei und verwenden den Paketmanager.

**AppImage:** `PrintCostProfit-2.1.0-amd64.AppImage`  
[AppImage herunterladen](https://github.com/nilose2014/PrintCostProfit/releases)

```bash
chmod +x PrintCostProfit-2.1.0-amd64.AppImage
./PrintCostProfit-2.1.0-amd64.AppImage
```

Linux-Pakete sind für 64-Bit-AMD64-Systeme vorgesehen. **Windows und Linux verwenden gemeinsam die Version 2.1.0. Linux-Pakete sind für AMD64 (x86_64) vorgesehen.**

## 2. Windows-Sicherheitshinweis

Windows-Dateien werden derzeit ohne kommerzielles Code-Signaturzertifikat bereitgestellt. SmartScreen oder andere Sicherheitssoftware kann warnen. Prüfen Sie die Herkunft aus dem offiziellen Repository. Ignorieren Sie keine echte Virenschutzmeldung und umgehen Sie keine Warnung, wenn die Herkunft nicht überprüfbar ist.

## 3. Hauptfunktionen

- **3D-Druckkostenrechner:** Schätzt Kosten anhand von Filamentverbrauch, Materialpreis, Druckzeit, Maschinenbetrieb, Abschreibung, Wartung und weiteren konfigurierten Ausgaben.
- **Preis und Rentabilität:** Zeigt geschätzte Herstellungskosten, Verkaufspreis, Gewinn, Marge und empfohlenen Preis. Ergebnisse hängen von den Eingaben ab.
- **Filamentinventar:** Verwaltet Marken, Materialien, Farben, Spulenmengen und Materialpreise.
- **Druckerprofile:** Speichert Geräteparameter für Kostenberechnungen.
- **Druckerüberwachung:** Für Snapmaker U1 ist vollständige Kompatibilität bestätigt. Andere Moonraker-, Fluidd- oder Mainsail-Drucker können abhängig von Konfiguration und Funktionen arbeiten.
- **Slicer-Integration:** Für Snapmaker Orca, OrcaSlicer und Creality Print. Die Kompatibilität beträgt ungefähr 90 % und variiert nach Version und Konfiguration; 100 % werden nicht garantiert.
- **G-Code-Verarbeitung:** Liest verfügbare Dateiinformationen, geschätzte Druckzeit, Materialverbrauch und Filament-Metadaten. Slicer-Schätzungen entsprechen nicht zwingend dem tatsächlichen Verbrauch.
- **Angebote, Rechnungen und Buchhaltung:** Werkzeuge für kaufmännische Dokumente und finanzielle Vorgänge.
- **Lokales SQLite:** Windows 2.1.0 speichert Daten lokal mit SQLite und Electron IPC.

## 4. Windows-Architektur — Version 2.1.0

Windows 2.1.0 lädt die Oberfläche aus lokalen Electron-Dateien und verwendet nicht mehr die frühere PowerShell-HTTP-Bridge. Die Oberfläche kommuniziert per IPC mit SQLite. Kompatible Drucker werden über Moonraker im Netzwerk angesprochen. Orca-G-Code wird über eine von Electron verwaltete lokale Dateiüberwachung empfangen. Alte Hinweise zum HTTP-Server oder zur PowerShell-Bridge gelten nicht für Windows 2.0.

## 5. Slicer-Integration

Die Integration ist für OrcaSlicer-basierte Anwendungen vorgesehen, insbesondere Snapmaker Orca, OrcaSlicer und Creality Print. Menüs können je nach Anwendung und Version variieren.

1. Öffnen Sie den Slicer und wählen Sie das Druckerprofil.
2. Öffnen Sie die Druckeinstellungen und aktivieren Sie bei Bedarf den Expertenmodus.
3. Suchen Sie **Sonstiges** und die Einstellung für Nachbearbeitungsskripte.
4. Folgen Sie den Integrationshinweisen des jeweiligen Pakets.
5. Speichern Sie das Profil, erzeugen Sie eine G-Code-Testdatei und prüfen Sie den Empfang der verfügbaren Informationen.

Windows 2.1.0 verwendet lokale Dateiüberwachung durch Electron. Verwenden Sie nicht die alten Anweisungen zur PowerShell-HTTP-Bridge.

## 6. Drucker-Netzwerk

Bei kompatiblen Moonraker-Druckern müssen Computer und Drucker im Netzwerk kommunizieren können. Ermitteln Sie die IP-Adresse, prüfen Sie den Moonraker-Zugriff und konfigurieren Sie die Verbindung in der Anwendung. Funktionen hängen von Drucker, Firmware und Netzwerk ab. Snapmaker U1 ist das Modell mit bestätigter vollständiger Kompatibilität.

## 7. Daten und Sicherungen

Windows Desktop verwendet eine lokale SQLite-Datenbank. Erstellen Sie regelmäßig Sicherungen, besonders vor Updates. Löschen oder verschieben Sie die Datenbank nicht während des Betriebs. Bei fehlgeschlagener Initialisierung bewahren Sie die Datenbank auf und untersuchen den Fehler, bevor Sie wichtige Daten eingeben.

## 8. Systemanforderungen

- **Windows:** Windows 10 oder 11, 64 Bit und ausreichend Speicherplatz. Netzwerkzugriff ist für die Druckerüberwachung erforderlich. Endanwenderpakete benötigen keine manuelle Installation von Node.js oder Python.
- **Linux:** 64-Bit-AMD64. Debian-Paket auf kompatiblen Debian-/Ubuntu-Systemen oder das AppImage verwenden.
- Optionale Integrationen: Snapmaker Orca, OrcaSlicer, Creality Print und kompatible Netzwerkdrucker.

## 9. Aktualisierung

1. Öffnen Sie die offiziellen Releases.
2. Lesen Sie die Hinweise und prüfen Sie System und Version.
3. Laden Sie das passende Paket herunter.
4. Sichern Sie wichtige Daten.
5. Installieren oder entpacken Sie das neue Paket.

Löschen Sie beim Update keine vorhandenen Daten. Windows und Linux haben getrennte Release-Zweige; prüfen Sie die Version.

## 10. Fehlerbehebung

- **Windows startet nicht:** ZIP vollständig entpacken und alle Dateien zusammenhalten. Fehlermeldung notieren.
- **Sicherheitswarnung:** Downloadquelle und Virenschutzmeldungen prüfen. Windows ist derzeit nicht kommerziell signiert.
- **Druckerüberwachung fehlerhaft:** Stromversorgung, Netzwerk, IP, Moonraker und Einstellungen prüfen.
- **Slicer-Integration fehlerhaft:** Version, Nachbearbeitung, G-Code und lokalen Dateieingang prüfen.
- **Daten werden nicht gespeichert:** Datenbank bewahren, SQLite-Initialisierung prüfen und Fehler notieren. Daten nicht als Notlösung löschen.
- **AppImage startet nicht:** `chmod +x` ausführen, im Terminal starten und Fehler prüfen. Bei `.deb` Installation und Abhängigkeiten prüfen.



## Neuigkeiten in Version 2.1.0

- Kamera-Integrationen für unterstützte Drucker hinzugefügt, darunter Bambu Lab A1, Snapmaker U1 und Creality-Kamerapfade.
- Benachrichtigungszentrale und Drucker-/Werkstattmeldungen erweitert.
- MoldLab mit 2D-Editor, 3D-Modellierung, Mold Studio für Boxen/Trays und Thermoform-Werkzeugen enthalten.
- Kleinere Fehler behoben und mehrere Übersetzungen der Oberfläche korrigiert.
- Windows, Linux und MoldLab Core verwenden Version 2.1.0.

## Programmabbildungen


![Kostenrechner](docs/screenshots/pcp-01-calculadora-datos.png)

![Druckermonitor](docs/screenshots/pcp-20-monitor-impresoras.png)

![Druckerkameras](docs/screenshots/pcp-26-camaras.png)

![Benachrichtigungen](docs/screenshots/pcp-17-centro-notificaciones.png)

![MoldLab 2D-Editor](docs/screenshots/moldlab-01-editor-2d.png)

![3D-Modellierung](docs/screenshots/moldlab-04-modelado-3d.png)

![Thermoformen](docs/screenshots/moldlab-03-termoformado.png)


## 11. Quellcode und Entwicklung

Quellcode: https://github.com/nilose2014/PrintCostProfit

```bash
npm install
npm start
```

Windows-Build:

```bash
npm run dist:win
```

Diese Befehle sind für Entwickler. Endanwender laden fertige Pakete über GitHub Releases herunter.

## 12. Lizenz, Urheberrecht und Support

Print Cost & Profit wird gemäß `LICENSE.txt` im Repository bereitgestellt. Lesen Sie die Lizenz vor einer Weitergabe oder Änderung.

Bei Problemen nennen Sie Version, Betriebssystem, relevante Drucker- und Slicer-Modelle/-Versionen, Beschreibung, vollständige Fehlermeldung und Reproduktionsschritte. Geben Sie keine Passwörter, privaten Schlüssel oder unnötigen persönlichen Daten an.

**Print Cost & Profit — Windows 2.1.0 / Linux 2.1.0**  
Entwickelt von Beatriz Toro Martin.
