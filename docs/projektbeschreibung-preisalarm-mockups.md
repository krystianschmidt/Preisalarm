# Preisalarm-Tool – Projektbeschreibung für Mockup-Erstellung

> **Zweck dieses Dokuments:** Grundlage, um vollständige, konsistente UI-Mockups
> zu erstellen. Es beschreibt jeden Screen mit Zweck, Komponenten, Zuständen
> (States), Interaktionen, Beispieldaten und Edge-Cases. Plattform: **Desktop-Web,
> lokal im Browser.** Visueller Charakter: **modern-clean, dezent poliert,
> dashboard-artig.**

---

## 1. Produkt in einem Satz

Ein leichtgewichtiges, lokal gehostetes Preisalarm-Tool, das nicht nur konkrete
Produkte (feste SKUs wie „iPhone 13"), sondern auch **unscharfe Produktkategorien
mit Attribut-Constraints** überwacht (z. B. „Winterreifen 205/55 R16, Marke
Continental oder Michelin, Menge 4") – wobei eine **KI im Dialog** die vage Eingabe
in eine strukturierte Produktspezifikation überführt und bei unsicheren Treffern
zur menschlichen Prüfung zurückfragt, statt still zu entscheiden.

### Das Alleinstellungsmerkmal
Bestehende Consumer-Tracker (Keepa, CamelCamelCamel) können nur konkrete
Produkte/URLs. B2B-Tools können Attribut-Matching, sind aber überladen und teuer.
Diese Lücke – **konsumentenseitig + KI-gestützte Fuzzy-Definition + leichtgewichtig
selbst gehostet** – füllt dieses Tool.

---

## 2. Design-System (verbindlich für alle Mockups)

Damit alle Screens zusammenpassen, gelten folgende Vorgaben.

### Layout-Grundgerüst
- **Persistente linke Sidebar** (ca. 240 px) mit Navigation. Immer sichtbar.
- **Hauptbereich** rechts, max. Inhaltsbreite ca. 1100–1200 px, zentriert mit
  großzügigem Außenabstand.
- **Top-Bar** im Hauptbereich (schmal, ca. 56–64 px): Seitentitel links,
  Kontextaktionen rechts (z. B. „+ Neues Produkt", Status-Indikator).
- Dashboard-Raster auf 12 Spalten gedacht; Karten („Cards") als primäres
  Strukturelement.

### Sidebar-Navigation (Reihenfolge von oben)
1. Logo / Produktname „**Preiswächter**" (Arbeitstitel)
2. **Dashboard** (Übersicht)
3. **Produkte** (die Watchlist)
4. **Review** (Prüf-Warteschlange) – mit Badge-Zähler bei offenen Einträgen
5. **Alarme** (ausgelöste Benachrichtigungen / Verlauf)
6. *Trennlinie*
7. **Einstellungen**
8. Ganz unten: Worker-Status-Indikator („Suche läuft" / „zuletzt 14:32")

### Farb- und Stil-Tonalität
- Heller, neutraler Hintergrund (Off-White / sehr helles Grau), Cards in Weiß mit
  weichem Schatten und ca. 8–12 px Radius.
- **Eine** ruhige Akzentfarbe (z. B. ein gedämpftes Blau/Indigo) für primäre
  Aktionen, aktive Nav-Items, Links.
- Semantische Farben sparsam: **Grün** = Preisziel erreicht / guter Deal,
  **Rot/Orange** = Preis gestiegen / Warnung, **Gelb/Amber** = Review nötig /
  unsicher, **Grau** = pausiert/neutral.
- Klare Typo-Hierarchie, viel Weißraum, dünne Trennlinien statt schwerer Rahmen.
- Zahlen (Preise) tabellarisch/monospaced ausgerichtet für saubere Spalten.

### Wiederkehrende Komponenten
- **Status-Badge** (Pill): aktiv / pausiert / Review / Ziel erreicht.
- **Produkt-Typ-Badge:** „Konkret" vs. „Kategorie" (visuell unterscheidbar).
- **Sparkline** (Mini-Preisverlauf) in Listen/Karten.
- **Preis-Delta-Indikator:** Pfeil + Prozent (grün runter / rot hoch).
- **Leerzustand-Block:** Illustration/Icon + erklärender Text + Primär-CTA.
- **Skeleton-Loader** für ladende Cards/Tabellen.
- **Toast/Inline-Banner** für Erfolg/Fehler.

---

## 3. Durchgängige Beispieldaten (für alle Mockups verwenden)

Damit die Mockups realistisch und konsistent wirken, überall dieselben Beispiele:

**Produkt A – Kategorie (Differenzierungs-Showcase)**
- Titel: „Winterreifen 205/55 R16"
- Typ: Kategorie
- Spec: Größe 205/55 R16, Marken: Continental, Michelin, Goodyear; Menge: 4;
  Saison: Winter; Zustand: neu
- Preisziel: **480,00 €** (für 4 Stück / Satz)
- Aktueller bester Preis: **512,40 €** (Satz, Händler „ReifenDirekt")
- Status: aktiv, 7 Tage getrackt
- Trend: leicht fallend

**Produkt B – Konkret**
- Titel: „Sony WH-1000XM5 Kopfhörer (schwarz)"
- Typ: Konkret
- Preisziel: **279,00 €**
- Aktueller Preis: **268,99 €** → **Ziel erreicht** (grün)
- Status: aktiv, Alarm heute ausgelöst

**Produkt C – Pausiert**
- Titel: „LEGO Technic 42158 NASA Rover"
- Typ: Konkret
- Preisziel: **180,00 €**, aktuell 199,00 €
- Status: pausiert

**Produkt D – In Definition / unvollständig**
- Titel (Entwurf): „Espressomaschine Siebträger"
- Typ: Kategorie (noch nicht fertig spezifiziert)
- Status: KI-Dialog offen

**Review-Beispiel**
- Produkt A, Kandidat: „4x Continental TS860 205/55 R16 91H" für 498 € – KI
  unsicher, ob Lastindex 91 vs. gewünschter Spec passt → Rückfrage.

---

## 4. Die Screens

### 4.1 Dashboard (Übersicht / Startseite)

**Zweck:** Schneller Gesamtüberblick: Was ist gut gelaufen (Ziele erreicht),
was braucht Aufmerksamkeit (Review), wie aktiv ist das Tool.

**Komponenten (von oben):**
- Top-Bar: „Dashboard" + rechts „+ Neues Produkt" (Primär-Button) und
  Worker-Status („Letzte Suche: heute 14:32 · Nächste: 18:00").
- **KPI-Karten-Reihe** (3–4 Cards):
  - „Aktive Produkte" (z. B. 12)
  - „Ziele erreicht" (z. B. 2) – grün hervorgehoben
  - „Offene Reviews" (z. B. 3) – amber, klickbar → Review-Screen
  - „Ersparnis-Potenzial" (Summe Differenz aktueller Preis ↔ Ziel)
- **Sektion „Aufmerksamkeit nötig":** kompakte Liste aus Review-Items und
  Produkten knapp am Ziel.
- **Sektion „Zuletzt erreichte Ziele":** Karten mit Produkt, erreichtem Preis,
  Delta zum Ziel, Zeitpunkt, „Zum Angebot"-Link.
- **Sektion „Watchlist-Snapshot":** die 5 wichtigsten getrackten Produkte als
  Zeilen mit Sparkline + aktuellem Preis + Delta.

**States:**
- *Geladen (Default):* mit Beispieldaten oben.
- *Loading:* KPI-Karten und Listen als Skeletons.
- *Leer (Erstnutzung):* großer Leerzustand „Noch keine Produkte – leg dein erstes
  an" + CTA „+ Neues Produkt" + ein kurzer 3-Schritt-Hinweis (Definieren →
  Tracken → Alarm).
- *Fehler (Suche fehlgeschlagen):* dezentes Inline-Banner „Letzte Suche
  fehlgeschlagen (API-Limit). Erneut versuchen."

**Interaktionen:**
- Klick auf KPI „Offene Reviews" → Review-Screen.
- Klick auf Watchlist-Zeile → Produktdetail.
- Hover auf Sparkline → Tooltip mit Datum/Preis.

---

### 4.2 Produkte (Watchlist)

**Zweck:** Alle überwachten Produkte verwalten – das Arbeitspferd des Tools.

**Komponenten:**
- Top-Bar: „Produkte" + „+ Neues Produkt".
- **Filter-/Sortierleiste:** Suchfeld (Titel), Filter-Chips (Alle / Aktiv /
  Pausiert / Ziel erreicht / Review), Typ-Filter (Konkret / Kategorie),
  Sortierung (zuletzt aktiv, größtes Delta, Name).
- **Ansichtsumschalter:** Tabelle ↔ Karten (Tabelle als Default für Desktop).
- **Tabelle (Default)** mit Spalten:
  - Produkt (Titel + Typ-Badge + ggf. Kurz-Spec wie „205/55 R16 · 4 Stk")
  - Status-Badge
  - Aktueller Preis (rechtsbündig, tabellarisch)
  - Preisziel
  - Delta (Pfeil + %, grün/rot)
  - Sparkline (7/30 Tage)
  - Zuletzt geprüft
  - Aktionen (⋯-Menü: Bearbeiten, Pausieren/Fortsetzen, Löschen)
- Zeile „Ziel erreicht" dezent grün hinterlegt; „pausiert" ausgegraut.

**States:**
- *Default:* gefüllte Tabelle (Produkte A–D + weitere).
- *Loading:* Tabellen-Skeleton (Zeilenplatzhalter).
- *Leer:* „Noch keine Produkte" + CTA.
- *Gefiltert leer:* „Keine Produkte für diesen Filter" + „Filter zurücksetzen".
- *Fehler:* Banner oben, Tabelle zeigt letzte bekannten Daten (mit Hinweis
  „Stand: gestern").

**Interaktionen:**
- Klick auf Zeile → Produktdetail.
- ⋯-Menü → Inline-Aktionen (Pausieren togglet Status sofort, mit Undo-Toast).
- Löschen → Bestätigungs-Dialog.
- Filter-Chip → Tabelle filtert ohne Reload.

---

### 4.3 Neues Produkt – KI-Definitions-Dialog ⭐ (Kern-Feature)

**Zweck:** Der namensgebende Differenzierer. Aus vager Eingabe wird im Chat-Dialog
eine strukturierte Spec. Die KI stellt **Gegenfragen** bei fehlenden/mehrdeutigen
Infos und füllt parallel sichtbar die Spec-Felder („Slot-Filling").

**Layout (zweispaltig):**
- **Links: Chat-Spalte** (ca. 55 %)
  - Verlauf aus Nachrichten-Bubbles (KI links, Nutzer rechts).
  - KI-Bubbles können **strukturierte Rückfragen** enthalten: Freitext *oder*
    klickbare Optionen (Chips/Buttons), z. B. „Welche Reifengröße?" mit Eingabe,
    oder „Welche Saison?" → [Sommer] [Winter] [Ganzjahr].
  - Eingabezeile unten mit Senden-Button; Platzhalter „Beschreibe dein Produkt …".
  - Start-Prompt-Vorschläge im Leerzustand (z. B. „Winterreifen in meiner Größe",
    „Bestimmtes Modell überwachen").
- **Rechts: Live-Spec-Panel** (ca. 45 %)
  - Überschrift „Produkt-Spezifikation" + Typ-Badge (wird automatisch
    Konkret/Kategorie).
  - **Felder, die sich live füllen**, während der Dialog fortschreitet:
    - Titel
    - Typ (Konkret / Kategorie)
    - Attribute (dynamische Key-Value-Liste, z. B. Größe, Marken, Menge, Saison,
      Zustand)
    - Preisziel (Eingabe)
    - Hinweis bei Kategorie: **„Preis pro Stück vs. pro Satz"**-Umschalter
      (wichtiger Domänen-Edge-Case bei Reifen!)
  - Noch leere/unsichere Felder sind **amber markiert** mit „KI fragt noch nach".
  - Primär-Button **„Produkt anlegen"** wird erst **aktiv**, wenn Pflichtfelder
    gefüllt und Spec konsistent ist.

**Beispiel-Dialogverlauf (für Mockup-Text):**
1. Nutzer: „Ich will Winterreifen tracken, 205er auf 16 Zoll."
2. KI: „Alles klar. Welche Marken sollen berücksichtigt werden – oder egal?" →
   Chips [Egal] [Bestimmte auswählen]. Spec-Panel: Größe „205/55 R16" gefüllt.
3. Nutzer wählt „Bestimmte auswählen", tippt „Conti, Michelin, Goodyear".
4. KI: „Wie viele Reifen brauchst du? Und soll dein Preisziel für **einen Reifen**
   oder den **kompletten Satz** gelten?" → [Pro Stück] [Pro Satz].
5. Nutzer: „4 Stück, Ziel gilt für den Satz: 480 €."
6. KI: „Passt. Ich habe alles. Du kannst das Produkt jetzt anlegen." → Button aktiv.

**States:**
- *Leer/Start:* Chat leer mit Vorschlags-Chips, Spec-Panel leer mit Platzhaltern.
- *Im Dialog:* gefüllte Bubbles, Spec füllt sich progressiv, „Produkt anlegen"
  noch inaktiv.
- *KI denkt:* Typing-Indikator (drei Punkte) in KI-Bubble.
- *Bereit:* alle Pflichtfelder grün, CTA aktiv.
- *Mehrdeutig:* KI-Bubble mit Auswahloptionen; betroffenes Spec-Feld amber.
- *Fehler (LLM/API):* Inline-Fehler-Bubble „Verbindung unterbrochen – erneut
  senden" + Retry.

**Interaktionen:**
- Senden per Enter/Button.
- Klick auf Options-Chip in KI-Bubble = zählt als Antwort, schreibt ins Spec.
- Felder im Spec-Panel sind **manuell editierbar** (Nutzer kann KI korrigieren).
- „Produkt anlegen" → speichert Spec, leitet zu Produktdetail oder zurück zur
  Watchlist (mit Erfolgs-Toast).
- „Abbrechen" → Verwerfen-Bestätigung, wenn Dialog begonnen.

---

### 4.4 Produktdetail / Preisverlauf

**Zweck:** Tiefenansicht eines Produkts: Preisverlauf, aktuelle beste Angebote,
Spec, Alarm-Konfiguration.

**Komponenten:**
- **Header:** Produkttitel + Typ-Badge + Status-Badge; rechts Aktionen
  (Bearbeiten, Pausieren, Löschen).
- **Kennzahlen-Zeile:** Aktueller bester Preis · Preisziel · Delta zum Ziel ·
  niedrigster je gemessener Preis · Anzahl beobachteter Händler.
- **Preisverlauf-Chart (groß, zentral):**
  - Liniendiagramm über Zeit (Recharts-Stil).
  - **Ziel-Linie** horizontal (gestrichelt) als Referenz.
  - Zeitraum-Umschalter: 7 T / 30 T / 90 T / Max.
  - Bei Kategorie: optional **mehrere Linien** (beste Preise je Marke/Händler)
    oder eine „Bester-Preis"-Hüllkurve – im Mockup als Mehrlinien-Chart mit
    Legende zeigen.
  - Hover-Tooltip: Datum, Preis, Händler.
- **Aktuelle Angebote (Tabelle):** Händler · Titel des gefundenen Treffers ·
  Preis · pro Stück/Satz · Match-Status (✓ verifiziert / ⚠ in Review) · „Zum
  Shop"-Link · zuletzt gesehen.
- **Spec-Karte (Seitenpanel oder unten):** strukturierte Attribute, Preisziel,
  pro Stück/Satz-Einstellung, Alarm-Schwelle, Such-Intervall – mit „Bearbeiten".
- **Alarm-Konfiguration:** Schwelle (Ziel), Kanal (ntfy/Push), An/Aus,
  „Nur einmal alarmieren bis Preis wieder steigt"-Option (Dedup-Hinweis).

**States:**
- *Default:* voller Chart + Angebote (Produkt A mit Mehrlinien-Chart als
  Vorzeige-Mockup).
- *Wenig Daten:* Chart mit Hinweis „Noch wenig Verlauf – erste Messung vor 1 Tag".
- *Loading:* Chart-Skeleton + Tabellen-Skeleton.
- *Ziel erreicht:* Banner oben grün „🎉 Preisziel erreicht – bestes Angebot 268,99 €
  bei MediaShop" + „Zum Angebot".
- *Pausiert:* abgeschwächte Darstellung + Banner „Tracking pausiert" + „Fortsetzen".
- *Keine Angebote gefunden:* Leerzustand in Angebote-Tabelle „Aktuell keine
  passenden Angebote".
- *Fehler:* Banner „Daten konnten nicht geladen werden".

**Interaktionen:**
- Zeitraum-Umschalter aktualisiert Chart.
- Legenden-Klick blendet Linien ein/aus.
- „Zum Shop" öffnet externen Link (neuer Tab).
- „Bearbeiten" → öffnet Spec-Bearbeitung (kann denselben KI-Dialog
  wiederverwenden oder ein Formular).

---

### 4.5 Review (Prüf-Warteschlange) ⭐

**Zweck:** Kernprinzip „Verifikation statt stiller Entscheidung". Hier landen
Treffer, bei denen die KI unsicher ist, ob sie zur Spec passen. Nutzer entscheidet.

**Komponenten:**
- Top-Bar: „Review" + Zähler „3 offen".
- **Liste/Stapel von Review-Karten**, je Karte:
  - Zugehöriges Produkt (Titel + Link).
  - **Gefundener Kandidat:** Treffer-Titel, Händler, Preis, pro Stück/Satz, Bild
    (falls vorhanden), externer Link.
  - **KI-Begründung der Unsicherheit:** kurzer Text, z. B. „Lastindex 91 statt
    angefragtem 94 – passt das?" oder „Marke nicht eindeutig erkennbar".
  - **Spec-Abgleich:** kompakte Gegenüberstellung Soll (Spec) ↔ Ist (Treffer) mit
    ✓/⚠ je Attribut.
  - **Aktionen:** [Passt – akzeptieren] (grün) · [Passt nicht – verwerfen] (grau) ·
    [Spec anpassen] (öffnet Dialog).
  - Optional: „Immer ähnliche akzeptieren/ablehnen" (Regel lernen).

**States:**
- *Default:* mehrere Karten (mind. das Continental-Beispiel).
- *Loading:* Karten-Skeletons.
- *Leer (alles geprüft):* freundlicher Leerzustand „Alles geprüft ✅ – keine
  offenen Reviews".
- *Nach Entscheidung:* Karte verschwindet mit kurzer Animation + Undo-Toast;
  Zähler sinkt.
- *Fehler:* Banner.

**Interaktionen:**
- Akzeptieren → Treffer wird verifizierter Match, fließt in Preisverlauf;
  ggf. Alarm-Check.
- Verwerfen → Treffer wird künftig ignoriert (für dieses Produkt).
- „Spec anpassen" → KI-Dialog/Formular, damit künftige Matches besser werden.
- Tastatur-Shortcuts optional (J/K navigieren, A akzeptieren, X verwerfen) – im
  Mockup als dezenter Hinweis.

---

### 4.6 Alarme (Benachrichtigungs-Verlauf)

**Zweck:** Chronik aller ausgelösten Preisalarme; Nachvollziehbarkeit.

**Komponenten:**
- Top-Bar: „Alarme".
- **Zeitlich gruppierte Liste** (Heute / Diese Woche / Älter), je Eintrag:
  - Produkt (Titel + Link), ausgelöster Preis, Preisziel, Delta, Händler,
    Zeitpunkt, Kanal (ntfy/Push-Icon), „Zum Angebot"-Link.
  - Markierung „noch verfügbar" vs. „Angebot evtl. abgelaufen".
- Filter: nach Produkt, Zeitraum.

**States:**
- *Default:* Liste mit Sony-XM5-Alarm von heute oben.
- *Leer:* „Noch keine Alarme ausgelöst".
- *Loading:* Skeleton-Zeilen.

**Interaktionen:**
- Klick auf Eintrag → Produktdetail (zum Zeitpunkt scrollen/markieren).
- „Zum Angebot" → externer Link.

---

### 4.7 Einstellungen

**Zweck:** Konfiguration des lokalen Tools.

**Struktur (Tabs oder Abschnitte):**
- **Allgemein:** Standardwährung, Sprache, Standard-Such-Intervall.
- **Benachrichtigungen:** ntfy-Topic/-Server, Test-Benachrichtigung senden,
  (später) E-Mail via Resend, Ruhezeiten („nicht zwischen 22–7 Uhr").
- **Datenquellen / API:** SerpApi-Key (maskiert), verbrauchtes Kontingent
  (z. B. „38 / 100 Suchen diesen Monat" mit Fortschrittsbalken), LLM-Key
  (maskiert), Modellauswahl (Definition vs. Verifikation – nur Anzeige).
- **Such-Verhalten:** Häufigkeit (z. B. täglich/2×täglich), max. Produkte,
  Region/Land.
- **Daten:** Export (CSV/JSON), DB-Pfad anzeigen, „Alle Daten löschen"
  (Gefahrzone, rot).

**States:**
- *Default:* gefüllte Felder, Keys maskiert mit „Anzeigen/Bearbeiten".
- *Key fehlt:* amber Hinweis „SerpApi-Key fehlt – Suche inaktiv" + Feld
  hervorgehoben.
- *Kontingent fast erschöpft:* Fortschrittsbalken rot „95 / 100".
- *Gespeichert:* Erfolgs-Toast.
- *Test-Benachrichtigung:* Lade- → Erfolg/Fehler-Feedback.

**Interaktionen:**
- Key bearbeiten → Eingabe maskiert, Speichern validiert.
- „Test senden" → ntfy-Push.
- „Alle Daten löschen" → doppelte Bestätigung (Text eintippen).

---

### 4.8 Onboarding (Erstnutzung)

**Zweck:** Beim allerersten Start das Tool einsatzbereit machen (lokales
Hobby-Tool, daher schlank halten).

**Ablauf (3 Schritte, modal oder Vollbild-Stepper):**
1. **Willkommen:** Kurzpitch + „Was dieses Tool anders macht" (Kategorie-Tracking).
2. **Keys hinterlegen:** SerpApi-Key + LLM-Key (mit Link „Wo bekomme ich die?")
   + ntfy-Topic. Jeder Schritt überspringbar mit Hinweis auf eingeschränkte
   Funktion.
3. **Erstes Produkt anlegen:** direkter Sprung in den KI-Definitions-Dialog,
   vorbefüllter Beispiel-Vorschlag.

**States:**
- *Schritt-für-Schritt:* Fortschrittsanzeige (1/3).
- *Key-Validierung:* live „gültig ✓ / ungültig ✗".
- *Übersprungen:* Hinweis-Banner im Dashboard, welche Funktion fehlt.

**Interaktionen:**
- Weiter/Zurück/Überspringen.
- Abschluss → Dashboard (oder direkt Produktdetail des angelegten Produkts).

---

## 5. Globale Zustände & Verhalten (für alle Screens beachten)

- **Worker-/Such-Status** ist global sichtbar (Sidebar unten + Dashboard-Top-Bar):
  „läuft gerade" (animiert), „zuletzt um HH:MM", „nächste um HH:MM", „fehlgeschlagen".
- **Loading:** überall Skeletons statt Spinner-Vollbild; Inhalte progressiv.
- **Empty States:** immer mit Icon/Illustration + erklärendem Satz + Primär-CTA.
- **Fehler:** dezente Inline-Banner, nie blockierende Modals (außer Datenverlust).
- **Toasts:** unten rechts, mit Undo wo sinnvoll (Pausieren, Löschen, Review-Aktion).
- **Bestätigungs-Dialoge** nur bei destruktiven Aktionen (Löschen, Daten leeren).
- **Pro Stück / pro Satz** ist ein durchgängiges Konzept (Reifen!) – überall, wo
  ein Kategorie-Preis erscheint, muss die Einheit erkennbar sein.

---

## 6. Prioritäten für die Mockups (falls gestaffelt)

1. **KI-Definitions-Dialog** (4.3) – das Herzstück, hier muss das Mockup glänzen.
2. **Produktdetail / Preisverlauf** (4.4) – zweitwichtigster Wow-Screen.
3. **Produkte/Watchlist** (4.2) und **Review** (4.5) – das tägliche Arbeiten.
4. **Dashboard** (4.1) – der Einstieg.
5. **Alarme, Einstellungen, Onboarding** (4.6–4.8) – Vervollständigung.

---

## 7. Was bewusst NICHT in die Mockups muss (Scope-Grenzen)

- Keine Mehrnutzer-/Login-/Account-Screens (lokal, single-user).
- Keine Zahlungs-/Abo-Flächen.
- Keine Mobile-spezifischen Layouts (Desktop-Web im Fokus; responsives
  Verhalten optional andeuten, aber nicht ausgestalten).
- Keine Admin-/Logging-Konsolen.

---

*Stand: Grundlage für Mockup-Erstellung. Tech-Stack (Next.js, TypeScript, SQLite/
Drizzle, SerpApi/Google Shopping, Claude für Slot-Filling & Verifikation, node-cron,
ntfy.sh, Recharts) ist separat im Konzept- und Implementierungsdokument festgehalten
und beeinflusst die Mockups nur indirekt (z. B. Recharts-Stil der Charts,
SerpApi-Kontingent in den Einstellungen).*
