# Urlaubszettel

Private App zum Planen von Reisen: Tagesplan, Karte mit Fahrzeiten, Packlisten, Kosten und Unterlagen. Hier liegt nur der Programmcode. Die Daten liegen in Firebase und sind nur nach Anmeldung mit einem freigeschalteten Google-Konto lesbar.

- `index.html`: die App
- `uz.js`: Anmeldung und Daten über Firebase, Unterlagen über Google Drive, Termine über Google Kalender
- `server/worker.js`: Cloudflare Worker, der Drive und Kalender dauerhaft verbunden hält, gemeinsam für Bürozettel und Urlaubszettel. Er speichert nichts und braucht `GOOGLE_ID`, `GOOGLE_GEHEIM`, `SCHLUESSEL`, `ERLAUBT`. Geheimnisse gehören nur nach Cloudflare, nie hierher
- `config.js`: Zugangsdaten des Firebase-Projekts (nicht geheim). Eigenes Projekt, getrennt von den anderen Zettel-Apps
- `firestore.rules`: Vorlage für die Zugriffsregeln, ohne echte Adressen. Zwei Adressen eintragen, der Rest gilt für alle Haushalte und Gäste
- `sw.js`, `manifest.webmanifest`: Installation und Start ohne Netz, schon angesehene Kartenstücke bleiben im Gerät
- `leaflet/`: Kartenbibliothek Leaflet 1.9.4 (BSD-2-Clause)

Unterlagen liegen im Google Drive der Person, die sie hochlädt, im Ordner „Urlaubszettel“ mit einem Unterordner je Reise. Die App sieht dort nur Dateien, die sie selbst angelegt hat.

Kartenbild: OpenStreetMap. Ortssuche: Photon, ersatzweise Nominatim. Fahrzeiten: FOSSGIS (ohne aktuellen Verkehr). An diese Dienste gehen Suchbegriffe und Koordinaten, keine Namen von Reisen.

Persönliche Reisedaten und Sicherungen gehören nicht in dieses Repository, es ist öffentlich.

## Gemeinsam planen

- Jeder Haushalt sieht nur die eigenen Reisen, legt sie an und lädt Gäste zu einzelnen Reisen ein. Der erste Haushalt sind die zwei Adressen in den Regeln.
- Neue Leute holt nur die erste Adresse in die App: Einstellungen, Haushalt und Einladungen. Ein Link gilt 14 Tage und für eine Person, entweder für einen eigenen Haushalt oder für einen bestehenden.
- Drive bleibt in jedem Haushalt dauerhaft verbunden. Der Worker prüft dafür in Firebase, ob das Konto zu einem Haushalt gehört, Freunde müssen nicht in `ERLAUBT` stehen. Den Kalender gibt es nur im ersten Haushalt, Gäste einzelner Reisen verbinden Drive etwa stündlich neu.
- Damit Verbindungen länger als 7 Tage halten, muss die App in der Google Cloud Console unter Zielgruppe auf „In Produktion“ stehen.
- Eingeladene öffnen einen Link, melden sich mit Google an und sehen nur diese eine Reise. Dafür müssen die Regeln aus `firestore.rules` in Firebase stehen.
- Ein Link gilt für beliebig viele Personen, bis er abgeschaltet oder jemand entfernt wird. Wer schon dabei ist, bleibt beim Abschalten dabei.
- Unterlagen in Drive sehen Eingeladene erst, wenn sie einzeln freigegeben werden. Die Dateinamen sehen sie.

## Fotos

Ein Titelbild je Eintrag, auf höchstens 1200 Pixel und höchstens 380 KB verkleinert, ohne Aufnahmeort. Es liegt in Firebase bei der Reise, damit auch Eingeladene es sehen. Vorschläge kommen aus Wikimedia Commons, Urheber und Lizenz stehen beim Foto.

## Ablauf und Reisearten

Vor der Reise sammelt man Ideen, unterwegs wandern sie mit „Heute erlebt“ in den Verlauf. Die Reiseart gibt Fortbewegung und Planungsweise vor: fester Ort mit Wegen ab der Unterkunft oder von Ort zu Ort mit Route. Beides lässt sich je Reise umstellen. Kurze Google-Maps-Links (`maps.app.goo.gl`) enthalten keine Position, die App speichert sie und sucht den Ort über den Namen.

## Google Kalender

Ist ein Kalender gewählt, überträgt die App Reisen, feste Termine und auf Wunsch Unterkünfte, solange sie offen ist. Sie ändert nur Termine, die sie selbst angelegt hat, und nichts Vergangenes. Ideen und unterwegs Erlebtes bleiben in der App.
