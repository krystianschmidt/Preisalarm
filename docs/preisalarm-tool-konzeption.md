# Preisalarm-Tool – Konzeption

> Status: Konzept vor der Implementierung. Dieses Dokument beschreibt **was** gebaut wird und **warum**, sowie alles, was vorab benötigt wird (Tools, Dienste, Datenmodell, Architektur). Es enthält **bewusst keine Implementierungsschritte**.

---

## 1. Vision in einem Satz

Ein leichtgewichtiges, lokal gehostetes Web-Tool, in dem ich Produkte – auch unscharfe Kategorien wie „Winterreifen 205/55 R16 von Continental, Michelin oder Goodyear" – mithilfe einer KI sauber definiere, das den Markt dann selbstständig regelmäßig danach absucht, einen Preisverlauf führt und mich bei guten Angeboten benachrichtigt.

---

## 2. Problem & Abgrenzung

Bestehende Tools decken zwei Extreme ab, aber nicht die Mitte:

| Kategorie | Beispiele | Limitierung für meinen Use-Case |
|---|---|---|
| Consumer-Preistracker | Keepa, CamelCamelCamel | Nur **konkrete** Produkte/SKUs bzw. URLs (oft Amazon-only). Keine flexible Kategorie. |
| Preisvergleiche | Idealo, Geizhals | Überladen; nur konkrete Produkte; keine eigene KI-gestützte Definition; ToS verbieten Scraping. |
| B2B-Pricing-Intelligence | Prisync, DataWeave, Browse.ai | Können zwar nach Attributen/Marken matchen, sind aber für Händler gebaut, schwergewichtig und teuer. |

**Die Lücke, die dieses Tool füllt:** konsumentenseitig **+** KI definiert eine unscharfe Kategorie mit Marken-/Attribut-Constraints **+** leichtgewichtig & selbst gehostet.

**Kern-Differenzierung:** Ein Produkt ist hier kein fixer SKU, sondern eine **Spezifikation** (Kategorie + Pflichtattribute + erlaubte Marken + Constraints). Genau diese Spezifikation entsteht im Dialog mit der KI.

---

## 3. Kernkonzept / Funktionsweise

Das Tool hat zwei klar getrennte Phasen:

1. **Definitionsphase (interaktiv, mit KI):** Ich gebe einen vagen Wunsch ein. Die KI führt einen kurzen Chat, stellt gezielte Rückfragen zu fehlenden oder mehrdeutigen Punkten und erzeugt am Ende ein strukturiertes **Produkt-Spec**, das in meine Liste eingetragen wird.
2. **Überwachungsphase (automatisch, im Hintergrund):** Ein Scheduler durchsucht periodisch den Markt anhand der gespeicherten Specs, filtert/matcht die Treffer, schreibt Preispunkte in einen Verlauf und benachrichtigt mich bei Unterschreiten einer Preisschwelle.

Wenn das Matching unsicher ist (Treffer passt vielleicht, vielleicht nicht), fragt die KI **erneut im Chat** nach – das Spec wird dadurch iterativ präziser, statt dass das Tool still falsch entscheidet.

---

## 4. Hauptfunktionen

- **KI-gestützte Produktdefinition** per Chat (Slot-Filling + Rückfragen).
- **Produktliste** mit allen getrackten Specs (aktiv/pausiert).
- **Sowohl konkrete Produkte** (z. B. „iPhone 13, 128 GB") **als auch unscharfe Kategorien** (z. B. „Winterreifen 205/55 R16, Marken X/Y/Z, min. 4 Stück").
- **Automatische, periodische Marktsuche** je Spec.
- **Preisverlauf** pro Produkt als Chart.
- **Aktuelle beste Angebote** je Produkt (mit Link zur Quelle).
- **Preis-Alerts** bei Unterschreiten einer definierten Schwelle.
- **Review-/Rückfrage-Chat** bei unsicheren Matches.

---

## 5. Nutzer-Flows (die wichtigsten Szenarien)

### 5.1 Produkt anlegen (KI-Dialog)

```mermaid
flowchart TD
    A["Nutzer: 'Winterreifen 205/55 R16'"] --> B[KI analysiert Eingabe]
    B --> C{Spec vollständig & eindeutig?}
    C -- Nein --> D["KI stellt gezielte Rückfrage<br/>z.B. 'Welche Marken? Wie viele Stück? Preisobergrenze?'"]
    D --> B
    C -- Ja --> E[KI erzeugt strukturiertes Produkt-Spec]
    E --> F[Nutzer bestätigt]
    F --> G[Spec wird in Liste gespeichert + aktiviert]
```

### 5.2 Hintergrund-Überwachung

```mermaid
flowchart TD
    S[Scheduler-Trigger z.B. 1x täglich] --> L[Alle aktiven Specs laden]
    L --> Q[Pro Spec: Such-Query erzeugen]
    Q --> R[Suche über Daten-API]
    R --> F1[Deterministischer Filter:<br/>Preis, Marke, Größe]
    F1 --> F2{Treffer eindeutig passend?}
    F2 -- Ja --> P[Preispunkt speichern]
    F2 -- Unsicher --> AI[LLM-Check]
    AI --> U{Klar?}
    U -- Ja --> P
    U -- Nein --> RV[Review-/Rückfrage-Queue<br/>KI fragt Nutzer per Chat]
    P --> AL{Unter Preisschwelle?}
    AL -- Ja --> N[Alert senden]
```

### 5.3 Preisverlauf ansehen
Detailseite eines Produkts zeigt den historischen Preisverlauf als Linien-Chart plus die aktuell besten gefundenen Angebote inkl. Quelllink.

### 5.4 Alert
Bei einem Preispunkt unter der Schwelle erhält der Nutzer eine Benachrichtigung (siehe Abschnitt 13).

---

## 6. Das Produkt-Spec (Herzstück)

Ein „Produkt" ist intern eine strukturierte Spezifikation. Sie entsteht im KI-Dialog und steuert sowohl die Suche als auch das Matching.

Konzeptionelle Felder:

- **type**: `concrete` (fixes Produkt) oder `category` (unscharf)
- **title**: Menschlich lesbarer Name
- **category**: z. B. „Winterreifen"
- **required_attributes**: Pflicht-Attribute, die ein Treffer erfüllen muss (z. B. Größe `205/55 R16`)
- **optional_attributes**: nice-to-have, beeinflussen ggf. Ranking
- **brand_allowlist**: erlaubte Marken (leer = alle)
- **quantity**: gewünschte Menge (z. B. 4 Reifen)
- **condition**: `new` / `used` / `any`
- **price_threshold**: Schwelle, ab der ein Alert ausgelöst wird (pro Stück oder gesamt)
- **search_queries**: von der KI generierte kanonische Suchbegriffe
- **match_rules**: Filterregeln, die deterministisch geprüft werden

Beispiel (konzeptionell):

```json
{
  "type": "category",
  "title": "Winterreifen 205/55 R16",
  "category": "Winterreifen",
  "required_attributes": { "size": "205/55 R16", "season": "winter" },
  "optional_attributes": { "load_index": "91", "speed_rating": "H" },
  "brand_allowlist": ["Continental", "Michelin", "Goodyear"],
  "quantity": 4,
  "condition": "new",
  "price_threshold": { "scope": "per_unit", "amount": 80, "currency": "EUR" },
  "search_queries": [
    "Winterreifen 205/55 R16 Continental",
    "Winterreifen 205/55 R16 Michelin",
    "Winterreifen 205/55 R16 Goodyear"
  ],
  "match_rules": {
    "must_include": ["205/55", "R16"],
    "must_match_brand": true
  }
}
```

> Dieses Schema final zu definieren ist die wichtigste Design-Aufgabe vor der Implementierung, weil es Suche, Matching, UI und Alerts gleichzeitig steuert.

---

## 7. Architektur-Überblick

Bewusst als **eine** Anwendung (Next.js) plus **ein** Hintergrund-Worker – minimaler Betriebsaufwand, läuft lokal.

```mermaid
flowchart LR
    subgraph App["Next.js App (lokal)"]
        UI[Web-UI: Liste, Detail, Chart, Chat]
        API[API-Routen]
    end
    subgraph Worker["Hintergrund-Worker"]
        CRON[Scheduler]
        PIPE[Such- & Match-Pipeline]
    end
    DB[(SQLite)]
    LLM[[LLM-API<br/>Tool-Calling]]
    SERP[[Such-API<br/>Google Shopping]]

    UI --> API
    API --> DB
    API --> LLM
    CRON --> PIPE
    PIPE --> DB
    PIPE --> SERP
    PIPE --> LLM
    PIPE --> NOTIFY[[Benachrichtigung]]
```

Komponenten:
- **Web-UI + API** (Next.js, App Router): Produktverwaltung, KI-Definitions-Chat, Detailseiten mit Chart, Review-Chat.
- **Hintergrund-Worker** (eigener Prozess): Scheduler + Pipeline, getrennt vom Web-Prozess für saubere Trennung.
- **SQLite**: persistiert Specs, Preispunkte, Matches, offene Reviews.
- **LLM-API**: Definition (Slot-Filling) und Match-Verifikation.
- **Such-API**: liefert die Roh-Angebote.
- **Benachrichtigung**: Push/E-Mail bei Alerts.

---

## 8. Die KI-Komponente im Detail

Die KI hat **drei** Aufgaben:

1. **Definition (Slot-Filling-Chat):** Vage Eingabe → strukturiertes Spec. Über **Tool-Calling / Structured Output** füllt das LLM ein vorgegebenes Schema. Solange Pflicht-Slots fehlen oder mehrdeutig sind, stellt es **eine gezielte Rückfrage** statt zu raten.
2. **Query-Generierung:** Aus dem Spec erzeugt es eine oder mehrere kanonische Such-Queries (z. B. je Marke eine).
3. **Match-Verifikation (nur im Zweifel):** Treffer, die der deterministische Filter nicht eindeutig akzeptiert/verwirft, prüft das LLM. Bleibt es unsicher, landet der Fall im **Review-Chat** und die KI fragt den Nutzer (Verhalten wie ein Chat – so gewünscht). *Stand 2026-12-30: nicht gebaut; warum, steht im Implementierungsplan bei Phase 7.*

Designprinzip: **Deterministik zuerst, LLM nur bei Unschärfe.** Das hält Kosten und Latenz niedrig und macht das Verhalten nachvollziehbar.

---

## 9. Datenquelle & Such-Strategie

**Primärquelle (Empfehlung): Google Shopping über einen SERP-API-Anbieter (z. B. SerpApi).**

Begründung:
- Aggregiert bereits hunderte Shops und liefert strukturierte Felder (Titel, Preis, Händler) → ideal für **unscharfe Kategorien**, weil eine Query genügt statt N Einzel-Scraper.
- Der Anbieter löst Anti-Bot/Proxy/Captcha – kein eigenes Scraping-Infrastruktur-Problem.
- Gratisstufe (250 Suchen/Monat bei SerpApi, Stand Dezember 2026) reicht für lokalen Betrieb.

**Bewusst NICHT:**
- **Direktes Scraping von Idealo/Geizhals** → verstößt gegen deren ToS, wird aktiv geblockt. Finger weg.
- **Amazon PA-API** als Hauptquelle → nur Amazon und erfordert qualifizierende Affiliate-Sales.

**Optional später:** gezielte Vertical-Scraper für einzelne Shops (z. B. Reifen-Shops) per Playwright, falls eine Kategorie schlecht abgedeckt ist. Kein Bestandteil des MVP.

---

## 10. Matching-Pipeline (konzeptionell)

Reihenfolge pro Spec:

1. **Query absetzen** (eine je generierter Such-Query).
2. **Deterministischer Vorfilter:** Preisbereich, Marken-Keyword, Pflicht-Strings (z. B. „205/55", „R16"), Zustand.
3. **Eindeutig passend** → Preispunkt speichern.
4. **Unsicher** → LLM-Check.
5. **LLM unsicher** → Review-Queue → KI-Rückfrage im Chat.
6. **Eindeutig unpassend** → verwerfen.
7. Nach dem Speichern: **Schwellen-Check** → ggf. Alert.

Ein „Match" wird gespeichert, damit derselbe Treffer nicht wiederholt zur Review führt und der Preisverlauf je Quelle nachvollziehbar bleibt.

---

## 11. Datenmodell (konzeptionell, nicht implementiert)

Entitäten und ihre wichtigsten Felder:

- **product** – das Spec: `id`, `title`, `type`, `spec_json`, `price_threshold`, `status (active/paused)`, `created_at`.
- **price_point** – ein gemessener Preis: `id`, `product_id`, `timestamp`, `source` (Händler), `url`, `price`, `currency`, `raw_title`.
- **match** – verifizierter Treffer pro Quelle: `id`, `product_id`, `source`, `url`, `last_seen`, `decision (accepted/rejected)`.
- **review_item** – offene Rückfrage: `id`, `product_id`, `candidate_json`, `question`, `status (open/resolved)`.
- **alert** – ausgelöste Benachrichtigung: `id`, `product_id`, `price_point_id`, `sent_at`, `channel`.

Persistenz: **SQLite** (eine Datei, kein DB-Server) – für lokal/single-user optimal. Spätere Migration auf Postgres ist bei Bedarf unkompliziert.

---

## 12. Tech-Stack / benötigte Tools

| Bereich | Wahl | Begründung |
|---|---|---|
| Sprache | **TypeScript** (durchgängig) | Eine Sprache für Frontend, API und Worker. |
| Web-Framework | **Next.js (App Router)** | Frontend + API in einem Prozess, leichtgewichtig. |
| UI-Komponenten | React + Tailwind CSS | Schnell, schlank. |
| Charts | **Recharts** | Einfache Preisverlauf-Charts. |
| Datenbank | **SQLite** | Kein Server, eine Datei, ideal lokal. |
| DB-Layer / ORM | **Drizzle** (Alt.: Prisma) | Typsicher, leichtgewichtig, gute SQLite-Unterstützung. |
| Hintergrund-Jobs | **node-cron** in eigenem `tsx`-Prozess | Sauber getrennt vom Web-Prozess. |
| LLM | **LLM mit Tool-Calling / Structured Output** (z. B. Claude oder GPT-Klasse) | Slot-Filling + Match-Verifikation. Anbieter ist austauschbar. |
| Suche | **SerpApi (Google Shopping)** | Aggregierte Angebote, kein eigenes Scraping. |
| Validierung | **Zod** | Schema-Validierung des Specs und der API-Antworten. |
| Benachrichtigung | **ntfy.sh** (MVP), später E-Mail via Resend | Push aufs Handy per HTTP-POST, null Setup. |
| Optional (später) | **Playwright** | Vertical-Scraper für einzelne Shops. |
| Runtime / Tooling | Node.js (LTS), npm/pnpm | Standard. |

---

## 13. Externe Dienste & Accounts (vorab zu besorgen)

- **SERP-API-Key** (SerpApi-Account; Gratisstufe genügt zum Start).
- **LLM-API-Key** (Anbieter nach Wahl).
- **ntfy** (kostenlos; entweder öffentlicher Server oder selbst gehostet) für Push-Alerts.
- Optional später: **Resend**-Account für E-Mail-Alerts.

Alle Keys gehören in eine lokale `.env`, nicht ins Repo.

---

## 14. Kosten-Einschätzung (Größenordnung)

- **Suche:** Gratisstufe (250 Suchen/Monat, Stand Dezember 2026) reicht für wenige Produkte bei täglicher Prüfung. Mehr Produkte/Frequenz → bezahlter SERP-Plan.
- **LLM:** Nur Definition + gelegentliche Match-Verifikation, also wenige Aufrufe → vernachlässigbare Kosten pro Monat bei privater Nutzung.
- **ntfy / SQLite / Hosting lokal:** kostenlos.

Stellschrauben zur Kostenkontrolle: Suchfrequenz pro Produkt, Anzahl Queries pro Spec, „LLM nur bei Unschärfe".

---

## 15. Rechtliches & Risiken

- **ToS beachten:** Keine Direktscrapes von Idealo/Geizhals & Co. Suche über offizielle/legitime API-Anbieter abwickeln.
- **Rate Limits:** SERP- und LLM-Limits respektieren; Scheduler entsprechend drosseln.
- **Datenqualität:** Aggregierte Treffer sind nicht immer exakt → genau deshalb der Matching-/Review-Schritt.
- **Robustheit:** Externe APIs können sich ändern; Fehler dürfen die Pipeline nicht crashen (pro Spec isoliert behandeln).
- **Keys/Secrets:** ausschließlich lokal, niemals committen.

---

## 16. Scope: MVP vs. später

**Im MVP enthalten:**
- KI-Definitions-Chat → Spec
- Produktliste (konkret + Kategorie)
- Tägliche Hintergrundsuche über SERP-API
- Deterministisches Matching + LLM-Check + Review-Chat
- Preisverlauf-Chart + beste Angebote
- ntfy-Alert bei Schwellenunterschreitung
- Single-User, lokal

**Bewusst später / nicht im MVP:**
- Multi-User & Authentifizierung
- E-Mail-Alerts
- Vertical-Scraper für einzelne Shops
- Mobile-App / Browser-Extension
- Erweiterte Analytics (saisonale Muster, Prognosen)

---

## 17. Annahmen & offene Punkte (anpassbar)

Folgende Defaults wurden gesetzt – bei Bedarf vor der Implementierung anpassen:

- **Suchfrequenz:** 1× täglich pro Produkt.
- **Datenquelle:** SerpApi (Google Shopping) als Primärquelle.
- **Benachrichtigung:** ntfy.sh im MVP (E-Mail später).
- **LLM-Anbieter:** offen / austauschbar – Architektur ist anbieterneutral.
- **Single-User, lokal:** Datenmodell ist aber so geschnitten, dass eine spätere Multi-User-Erweiterung möglich ist.
- **Verhalten bei Unsicherheit:** KI fragt per Chat nach (Review-Queue), entscheidet nicht still selbst.

---
