# Preisalarm-Tool – Implementierungsplan

> Schritt-für-Schritt-Anleitung zur Umsetzung des Konzepts. Aufgebaut in **Phasen 0–10**. Jede Phase hat ein Ziel, konkrete Schritte, relevante Code-Bausteine und ein **„Definition of Done" (DoD)** zur Selbstkontrolle. Reihenfolge ist bewusst gewählt: erst die riskanten/fundamentalen Teile (Datenquelle, Datenmodell, Spec), dann die KI, dann Pipeline & UI.
>
> Stack-Stand verifiziert: SerpApi Google Shopping, Drizzle ORM (`defineConfig`, `dialect: 'sqlite'`), Anthropic SDK (Tool Use / Structured Outputs, Modell `claude-opus-4-8`). Bibliotheks-Details können sich ändern – bei Abweichungen immer die offizielle Doku gegenchecken.

---

## Leitprinzipien für die Umsetzung

1. **Datenquelle zuerst.** Das größte Risiko ist die Qualität/Form der SERP-Daten. Erst verstehen, dann darauf aufbauen.
2. **Deterministik vor LLM.** Filter (Preis, Marke, Pflicht-Strings) laufen immer; das LLM nur bei Unschärfe. Spart Geld, Latenz, Fehlerquellen.
3. **Spec ist die Quelle der Wahrheit.** Suche, Matching, UI und Alerts leiten sich aus dem Produkt-Spec ab. Das Spec-Schema früh festnageln.
4. **Zwei Prozesse, eine DB.** Next.js (UI + API) und der Worker (Scheduler + Pipeline) laufen getrennt, teilen sich aber die SQLite-Datei (WAL-Modus).
5. **Pro Spec isoliert.** Ein Fehler bei einem Produkt darf den Durchlauf der anderen nicht abbrechen.

---

## Phase 0 – Voraussetzungen & Accounts

**Ziel:** Alles bereit, um die erste Zeile Code zu schreiben.

**Schritte:**

1. **Node.js LTS** installieren (aktuelle LTS-Version). Paketmanager wählen (`pnpm` empfohlen, `npm` geht auch).
2. **Accounts/Keys besorgen:**
   - **SerpApi**: Account anlegen, API-Key kopieren (Gratisstufe mit 250 Suchen/Monat genügt zum Start).
   - **Anthropic API** (oder anderer LLM-Anbieter): API-Key erstellen.
   - **ntfy**: Ein eindeutiges, schwer zu erratenes Topic festlegen (z. B. `preisalarm-<zufallsstring>`). Die ntfy-App aufs Handy laden und dieses Topic abonnieren. Kein Account nötig.
3. Editor mit TypeScript-Support einrichten.

**DoD:** `node -v` zeigt LTS; alle drei Keys/Topics liegen bereit (noch nicht im Repo).

---

## Phase 1 – Projekt-Setup

**Ziel:** Lauffähiges Next.js-Skelett mit sauberer Ordnerstruktur und Env-Handling.

**Schritte:**

1. Next.js (App Router, TypeScript) aufsetzen, Tailwind aktivieren.
2. Abhängigkeiten installieren:
   ```bash
   # Laufzeit
   pnpm add drizzle-orm better-sqlite3 zod recharts node-cron @anthropic-ai/sdk
   # Dev
   pnpm add -D drizzle-kit @types/better-sqlite3 tsx @types/node-cron
   ```
3. **Zielordnerstruktur** anlegen:
   ```
   price-watcher/
     app/
       page.tsx                  # Produktliste
       products/[id]/page.tsx    # Detail + Preisverlauf
       api/
         products/route.ts       # GET (Liste), POST (anlegen)
         products/[id]/route.ts  # GET/PATCH/DELETE
         chat/route.ts           # KI-Definitionsdialog
         reviews/route.ts        # offene Rückfragen beantworten
     src/
       db/
         schema.ts               # Drizzle-Tabellen
         index.ts                # DB-Verbindung
         migrate.ts              # programmatische Migration
       lib/
         spec.ts                 # Zod-Spec + Typen
         llm/
           define.ts             # Slot-Filling-Dialog
           verify.ts             # Match-Verifikation
         search/serpapi.ts       # SERP-Client
         match/
           filter.ts             # deterministischer Filter
           pipeline.ts           # Orchestrierung pro Spec
         notify/ntfy.ts          # Alert-Versand
       worker/
         index.ts                # node-cron-Einstieg
     drizzle/                    # generierte Migrationen
     data/                       # SQLite-Datei (gitignored)
     drizzle.config.ts
     .env
     .env.example
   ```
4. **`.env.example`** anlegen (und reale Werte in `.env`, die gegitignored ist):
   ```bash
   DATABASE_URL=./data/app.db
   SERPAPI_KEY=
   ANTHROPIC_API_KEY=
   NTFY_TOPIC=preisalarm-deintopic
   NTFY_SERVER=https://ntfy.sh
   # Region für Suche
   SEARCH_GL=de
   SEARCH_HL=de
   SEARCH_GOOGLE_DOMAIN=google.de
   ```
5. `.gitignore` ergänzen: `.env`, `/data`, `node_modules`, `.next`.

**DoD:** Dev-Server startet, leere Startseite lädt; `.env` wird nicht eingecheckt.

---

## Phase 2 – SERP-Spike (Datenquelle isoliert verstehen)

**Ziel:** Eine echte Google-Shopping-Antwort sehen und die tatsächliche Feldstruktur kennen, **bevor** Datenmodell und Matching darauf aufbauen.

**Hintergrund (verifiziert):** Endpoint ist `https://serpapi.com/search` mit `engine=google_shopping`. Wichtige Parameter: `q` (Query), `gl` (Land, z. B. `de`), `hl` (Sprache), `google_domain` (z. B. `google.de`), optional `location`, `min_price`/`max_price`, sowie `num` (max. 100). Ergebnisse liegen typischerweise im Array `shopping_results` mit Feldern wie `title`, `price`, `extracted_price`, `source` (Händler), `link`/`product_link`, `thumbnail`. **Die genauen Feldnamen unbedingt an einer echten Antwort verifizieren**, da sie sich ändern können.

**Schritte:**

1. Minimaler SERP-Client `src/lib/search/serpapi.ts`:
   ```ts
   const BASE = "https://serpapi.com/search";

   export interface RawOffer {
     title: string;
     price: number | null;     // aus extracted_price
     currency: string | null;
     merchant: string | null;  // aus source
     url: string | null;       // link / product_link
     thumbnail: string | null;
     rawTitle: string;
   }

   export async function searchGoogleShopping(query: string): Promise<RawOffer[]> {
     const params = new URLSearchParams({
       engine: "google_shopping",
       q: query,
       gl: process.env.SEARCH_GL ?? "de",
       hl: process.env.SEARCH_HL ?? "de",
       google_domain: process.env.SEARCH_GOOGLE_DOMAIN ?? "google.de",
       num: "40",
       api_key: process.env.SERPAPI_KEY!,
     });

     const res = await fetch(`${BASE}?${params}`);
     if (!res.ok) throw new Error(`SerpApi ${res.status}`);
     const data = await res.json();

     const results = data.shopping_results ?? [];
     return results.map((r: any): RawOffer => ({
       title: r.title ?? "",
       price: typeof r.extracted_price === "number" ? r.extracted_price : null,
       currency: r.currency ?? "EUR",
       merchant: r.source ?? null,
       url: r.product_link ?? r.link ?? null,
       thumbnail: r.thumbnail ?? null,
       rawTitle: r.title ?? "",
     }));
   }
   ```
2. Einmal-Skript laufen lassen (`tsx`), das `searchGoogleShopping("Winterreifen 205/55 R16 Continental")` aufruft und die Roh-JSON **in eine Datei** schreibt. Diese Datei studieren.
3. Notieren: Welche Felder sind verlässlich gefüllt? Wie sieht `source` aus? Sind Preise pro Stück oder pro Set? Gibt es Varianten/Dubletten?

> **Kosten-Hinweis:** Es gibt auch die Engine `google_shopping_light` (leichter/günstiger). Für den Start reicht `google_shopping`; bei Budgetdruck später vergleichen. Identische Queries werden 1 h lang gecacht (Cache-Treffer sind kostenlos).

**DoD:** Eine reale SERP-Antwort liegt als Datei vor; die `RawOffer`-Abbildung stimmt mit den echten Feldnamen überein.

---

## Phase 3 – Datenbank & Schema (Drizzle + SQLite)

**Ziel:** Persistenz steht, Migrationen funktionieren, DB-Browser zeigt die Tabellen.

**Hintergrund (verifiziert):** Drizzle-Config nutzt `defineConfig` aus `drizzle-kit` mit `dialect: 'sqlite'`. Verbindung über `drizzle-orm/better-sqlite3`. Migrationen via `drizzle-kit generate` + `drizzle-kit migrate` (für schnelles lokales Iterieren alternativ `drizzle-kit push`). GUI: `drizzle-kit studio`.

**Schritte:**

1. **`drizzle.config.ts`:**
   ```ts
   import { defineConfig } from "drizzle-kit";
   export default defineConfig({
     dialect: "sqlite",
     schema: "./src/db/schema.ts",
     out: "./drizzle",
     dbCredentials: { url: process.env.DATABASE_URL ?? "./data/app.db" },
   });
   ```
2. **`src/db/schema.ts`** – Tabellen gemäß Konzept-Datenmodell:
   ```ts
   import { sqliteTable, integer, text, real } from "drizzle-orm/sqlite-core";

   export const products = sqliteTable("products", {
     id: integer("id").primaryKey({ autoIncrement: true }),
     title: text("title").notNull(),
     type: text("type", { enum: ["concrete", "category"] }).notNull(),
     specJson: text("spec_json").notNull(),        // serialisiertes Spec (Zod-validiert)
     thresholdAmount: real("threshold_amount"),
     thresholdScope: text("threshold_scope", { enum: ["per_unit", "total"] }),
     currency: text("currency").default("EUR"),
     status: text("status", { enum: ["active", "paused"] }).notNull().default("active"),
     createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
   });

   export const pricePoints = sqliteTable("price_points", {
     id: integer("id").primaryKey({ autoIncrement: true }),
     productId: integer("product_id").notNull().references(() => products.id),
     timestamp: integer("timestamp", { mode: "timestamp" }).notNull(),
     source: text("source"),       // Händler
     url: text("url"),
     price: real("price").notNull(),
     currency: text("currency").default("EUR"),
     rawTitle: text("raw_title"),
   });

   export const matches = sqliteTable("matches", {
     id: integer("id").primaryKey({ autoIncrement: true }),
     productId: integer("product_id").notNull().references(() => products.id),
     source: text("source"),
     url: text("url"),
     lastSeen: integer("last_seen", { mode: "timestamp" }).notNull(),
     decision: text("decision", { enum: ["accepted", "rejected"] }).notNull(),
   });

   export const reviewItems = sqliteTable("review_items", {
     id: integer("id").primaryKey({ autoIncrement: true }),
     productId: integer("product_id").notNull().references(() => products.id),
     candidateJson: text("candidate_json").notNull(),
     question: text("question").notNull(),
     status: text("status", { enum: ["open", "resolved"] }).notNull().default("open"),
     createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
   });

   export const alerts = sqliteTable("alerts", {
     id: integer("id").primaryKey({ autoIncrement: true }),
     productId: integer("product_id").notNull().references(() => products.id),
     pricePointId: integer("price_point_id").notNull().references(() => pricePoints.id),
     sentAt: integer("sent_at", { mode: "timestamp" }).notNull(),
     channel: text("channel").notNull(),
   });
   ```
3. **`src/db/index.ts`** – Verbindung mit WAL (wichtig, weil App **und** Worker dieselbe Datei nutzen):
   ```ts
   import { drizzle } from "drizzle-orm/better-sqlite3";
   import Database from "better-sqlite3";
   import * as schema from "./schema";

   const sqlite = new Database(process.env.DATABASE_URL ?? "./data/app.db");
   sqlite.pragma("journal_mode = WAL");     // erlaubt gleichzeitiges Lesen/Schreiben
   sqlite.pragma("busy_timeout = 5000");    // wartet statt sofort zu failen

   export const db = drizzle(sqlite, { schema });
   ```
4. Migration generieren und anwenden:
   ```bash
   pnpm drizzle-kit generate
   pnpm drizzle-kit migrate
   ```
5. Mit `pnpm drizzle-kit studio` prüfen, dass alle Tabellen existieren.

**DoD:** Tabellen sind in Drizzle Studio sichtbar; WAL ist aktiv; eine Test-Insert/Select-Abfrage läuft.

---

## Phase 4 – Das Produkt-Spec (Zod-Schema)

**Ziel:** Das zentrale Datenobjekt formal festnageln. Dieses Schema steuert KI, Suche und Matching gleichzeitig.

**Schritte:**

1. **`src/lib/spec.ts`** – Zod-Schema + abgeleitete Typen:
   ```ts
   import { z } from "zod";

   export const priceThreshold = z.object({
     scope: z.enum(["per_unit", "total"]),
     amount: z.number().positive(),
     currency: z.string().default("EUR"),
   });

   export const productSpec = z.object({
     type: z.enum(["concrete", "category"]),
     title: z.string().min(1),
     category: z.string().min(1),
     requiredAttributes: z.record(z.string()).default({}),
     optionalAttributes: z.record(z.string()).default({}),
     brandAllowlist: z.array(z.string()).default([]),
     quantity: z.number().int().positive().default(1),
     condition: z.enum(["new", "used", "any"]).default("new"),
     priceThreshold: priceThreshold.optional(),
     searchQueries: z.array(z.string().min(1)).min(1),
     matchRules: z.object({
       mustInclude: z.array(z.string()).default([]),   // Pflicht-Strings im Titel
       mustMatchBrand: z.boolean().default(false),
     }).default({ mustInclude: [], mustMatchBrand: false }),
   });

   export type ProductSpec = z.infer<typeof productSpec>;
   ```
2. Hilfsfunktionen: `parseSpec(json)` (validiert beim Lesen aus DB) und `serializeSpec(spec)`.
3. Diese Zod-Definition wird gleichzeitig als JSON-Schema-Vorlage für das LLM-Tool genutzt (Phase 5).

**DoD:** Ein Beispiel-Spec (Winterreifen) validiert erfolgreich; ein bewusst kaputtes Spec wird abgelehnt.

---

## Phase 5 – KI-Definitionsdialog (Slot-Filling + Rückfragen)

**Ziel:** Aus vager Eingabe wird im Chat ein valides Spec. Bei fehlenden/mehrdeutigen Angaben stellt die KI **eine gezielte Rückfrage**, statt zu raten.

**Hintergrund (verifiziert):** Anthropic-SDK `@anthropic-ai/sdk`, Modell `claude-opus-4-8` (für den Definitionsdialog Qualität wichtig). `max_tokens` ist Pflicht. Strukturierte Ausgaben gehen über **Tool Use** (robuster, versionsstabil) oder die neueren **Structured Outputs** (`output_config.format`). Hier: **Zwei-Tool-Ansatz**, damit das Modell sauber zwischen „nachfragen" und „fertig" unterscheidet.

**Designidee – zwei Tools:**
- `ask_clarifying_question` → das Modell stellt genau eine Rückfrage (Slot fehlt/mehrdeutig).
- `save_product_spec` → das Modell liefert das vollständige Spec (Schema = das Zod-Spec aus Phase 4).

**Schritte:**

1. **`src/lib/llm/define.ts`:**
   ```ts
   import Anthropic from "@anthropic-ai/sdk";
   const client = new Anthropic(); // liest ANTHROPIC_API_KEY aus der Env

   const SYSTEM = `Du hilfst, ein Produkt für ein Preisalarm-Tool exakt zu definieren.
   Es gibt konkrete Produkte (z.B. "iPhone 13 128GB") und unscharfe Kategorien
   (z.B. "Winterreifen 205/55 R16, Marken X/Y, 4 Stück").
   Frage gezielt nach, solange Pflichtangaben fehlen oder mehrdeutig sind
   (Pflicht-Attribute, erlaubte Marken, Menge, Preisobergrenze, Zustand).
   Stelle immer nur EINE Frage zur Zeit. Wenn alles klar ist, rufe save_product_spec auf
   und erzeuge sinnvolle searchQueries (z.B. pro Marke eine).`;

   const tools = [
     {
       name: "ask_clarifying_question",
       description: "Stelle EINE gezielte Rückfrage, wenn Angaben fehlen oder mehrdeutig sind.",
       input_schema: {
         type: "object",
         properties: { question: { type: "string" } },
         required: ["question"],
       },
     },
     {
       name: "save_product_spec",
       description: "Speichere das vollständige, eindeutige Produkt-Spec.",
       input_schema: {
         // Entspricht dem Zod-Spec aus Phase 4 (als JSON-Schema)
         type: "object",
         properties: {
           type: { type: "string", enum: ["concrete", "category"] },
           title: { type: "string" },
           category: { type: "string" },
           requiredAttributes: { type: "object", additionalProperties: { type: "string" } },
           optionalAttributes: { type: "object", additionalProperties: { type: "string" } },
           brandAllowlist: { type: "array", items: { type: "string" } },
           quantity: { type: "integer", minimum: 1 },
           condition: { type: "string", enum: ["new", "used", "any"] },
           priceThreshold: {
             type: "object",
             properties: {
               scope: { type: "string", enum: ["per_unit", "total"] },
               amount: { type: "number" },
               currency: { type: "string" },
             },
           },
           searchQueries: { type: "array", items: { type: "string" }, minItems: 1 },
           matchRules: {
             type: "object",
             properties: {
               mustInclude: { type: "array", items: { type: "string" } },
               mustMatchBrand: { type: "boolean" },
             },
           },
         },
         required: ["type", "title", "category", "searchQueries"],
       },
     },
   ] as const;

   export async function runDefineTurn(history: Anthropic.MessageParam[]) {
     const msg = await client.messages.create({
       model: "claude-opus-4-8",
       max_tokens: 1024,
       system: SYSTEM,
       tools: tools as any,
       messages: history,
     });
     return msg; // content auf tool_use-Blöcke prüfen
   }
   ```
2. **`app/api/chat/route.ts`** (Route Handler, Node-Runtime): nimmt den bisherigen Verlauf entgegen, ruft `runDefineTurn` auf und unterscheidet:
   - `tool_use` = `ask_clarifying_question` → Frage an die UI zurückgeben, Verlauf fortsetzen.
   - `tool_use` = `save_product_spec` → `input` mit `productSpec.parse()` (Phase 4) validieren. Bei Erfolg: Produkt in DB anlegen. Bei Zod-Fehler: Fehlermeldung als Tool-Result zurück ans Modell, damit es korrigiert.
3. **Wichtig:** Den **gesamten** Verlauf bei jedem Aufruf mitsenden (das Modell ist zustandslos). Tool-Ergebnisse als `tool_result`-Blöcke zurückgeben.

> Alternative zum Tool-Use-Ansatz: **Structured Outputs** über `output_config.format` mit dem Zod-Spec. Tool Use ist hier aber bewusst gewählt, weil der Zwei-Tool-Ansatz das „Nachfragen vs. Fertigstellen" sauber abbildet.

**DoD:** Im Terminal/Postman: vage Eingabe „Winterreifen" → KI fragt nach Größe/Marken/Menge/Preis → nach Antworten kommt ein valides, in der DB gespeichertes Spec.

---

## Phase 6 – Deterministischer Filter

**Ziel:** Aus `RawOffer[]` die eindeutig passenden, eindeutig unpassenden und die unsicheren Treffer trennen – ohne LLM.

**Schritte:**

1. **`src/lib/match/filter.ts`:**
   ```ts
   import type { ProductSpec } from "../spec";
   import type { RawOffer } from "../search/serpapi";

   export type Verdict = "accept" | "reject" | "uncertain";

   export function classifyOffer(spec: ProductSpec, offer: RawOffer): Verdict {
     const title = offer.rawTitle.toLowerCase();

     // 1) Pflicht-Strings (z.B. "205/55", "r16")
     for (const token of spec.matchRules.mustInclude) {
       if (!title.includes(token.toLowerCase())) return "reject";
     }

     // 2) Marke
     if (spec.matchRules.mustMatchBrand && spec.brandAllowlist.length > 0) {
       const brandHit = spec.brandAllowlist.some((b) => title.includes(b.toLowerCase()));
       if (!brandHit) return "reject";
     }

     // 3) Preisobergrenze
     if (spec.priceThreshold && offer.price != null) {
       const limit =
         spec.priceThreshold.scope === "per_unit"
           ? spec.priceThreshold.amount
           : spec.priceThreshold.amount; // bei "total" ggf. /quantity je nach Datenlage
       if (offer.price > limit * 1.5) return "reject"; // klar zu teuer
     }

     // 4) Preis fehlt oder Titel grenzwertig → LLM entscheiden lassen
     if (offer.price == null) return "uncertain";

     // 5) Heuristik: alle harten Kriterien erfüllt, aber Kategorie unklar?
     //    Wenn mustInclude leer ODER keine Marken-Pflicht → eher uncertain als blind accept
     if (spec.matchRules.mustInclude.length === 0 && !spec.matchRules.mustMatchBrand) {
       return "uncertain";
     }

     return "accept";
   }
   ```
2. Schwellen/Heuristiken bewusst konservativ wählen: im Zweifel `uncertain` (→ LLM/Review), nicht blind `accept`.

**DoD:** Mit den realen Offers aus Phase 2 liefert der Filter plausible Verdicts; offensichtlich falsche Treffer werden `reject`.

---

## Phase 7 – LLM-Match-Verifikation (nur bei `uncertain`)

> **Stand 2026-12-30: nicht gebaut, mit Absicht.** Unklar ist ein Angebot, wenn sein Titel etwas nicht sagt (Größe, Stückzahl) oder die Spezifikation nichts Unterscheidendes verlangt. Ein Modell sähe dasselbe und müsste raten. Unklare Angebote gehen deshalb direkt in die Review-Warteschlange.

**Ziel:** Unsichere Treffer einzeln prüfen lassen. Bleibt es unklar → Review-Item anlegen (KI fragt später den Nutzer).

**Schritte:**

1. **`src/lib/llm/verify.ts`** – günstigeres Modell genügt hier (z. B. `claude-haiku-4-5` oder `claude-sonnet-4-6`), Structured Output bzw. ein einzelnes Tool mit Enum-Antwort:
   ```ts
   import Anthropic from "@anthropic-ai/sdk";
   const client = new Anthropic();

   export type VerifyResult = { decision: "accept" | "reject" | "ask"; question?: string };

   export async function verifyMatch(specTitle: string, rules: string, rawTitle: string): Promise<VerifyResult> {
     const msg = await client.messages.create({
       model: "claude-haiku-4-5",
       max_tokens: 512,
       tools: [{
         name: "report",
         description: "Bewerte, ob das Angebot zum gesuchten Produkt passt.",
         input_schema: {
           type: "object",
           properties: {
             decision: { type: "string", enum: ["accept", "reject", "ask"] },
             question: { type: "string" },
           },
           required: ["decision"],
         },
       }],
       tool_choice: { type: "tool", name: "report" },
       messages: [{
         role: "user",
         content: `Gesucht: ${specTitle}\nRegeln: ${rules}\nAngebotstitel: "${rawTitle}"\n` +
           `Passt das? Bei Unsicherheit decision="ask" und eine kurze Rückfrage formulieren.`,
       }],
     });
     const block = msg.content.find((c) => c.type === "tool_use") as any;
     return block?.input as VerifyResult;
   }
   ```
2. Bei `decision === "ask"` → `review_items` mit Frage und Kandidat anlegen (`status: "open"`).
3. **`app/api/reviews/route.ts`**: offene Reviews auflisten und beantworten. Die Antwort des Nutzers fließt zurück – entweder direkt als Entscheidung gespeichert oder (besser) ergänzt das Spec dauerhaft (z. B. neuer `mustInclude`-Token), damit derselbe Fall künftig deterministisch entschieden wird.

**DoD:** Ein `uncertain`-Offer wird vom LLM entschieden; ein wirklich mehrdeutiger Fall erzeugt ein Review-Item mit sinnvoller Frage.

---

## Phase 8 – Match-Pipeline (Orchestrierung)

**Ziel:** Ein Spec end-to-end verarbeiten: Suchen → Filtern → ggf. Verifizieren → Preispunkte schreiben → Alert prüfen.

**Schritte:**

1. **`src/lib/match/pipeline.ts`:**
   ```ts
   import { db } from "../../db";
   import { pricePoints, matches, products } from "../../db/schema";
   import { parseSpec } from "../spec";
   import { searchGoogleShopping } from "../search/serpapi";
   import { classifyOffer } from "./filter";
   import { verifyMatch } from "../llm/verify";
   import { maybeAlert } from "../notify/ntfy";

   export async function runCheckForProduct(product: typeof products.$inferSelect) {
     const spec = parseSpec(product.specJson);
     const now = new Date();

     for (const query of spec.searchQueries) {
       let offers;
       try {
         offers = await searchGoogleShopping(query);
       } catch (e) {
         console.error(`[${product.id}] Suche fehlgeschlagen: ${query}`, e);
         continue; // pro Query isoliert
       }

       for (const offer of offers) {
         if (offer.price == null || !offer.url) continue;

         let verdict = classifyOffer(spec, offer);
         if (verdict === "uncertain") {
           const r = await verifyMatch(spec.title, JSON.stringify(spec.matchRules), offer.rawTitle);
           verdict = r.decision === "accept" ? "accept" : r.decision === "reject" ? "reject" : "uncertain";
           if (r.decision === "ask") {
             // Review-Item anlegen (hier: einfügen in review_items) und weiter
             continue;
           }
         }
         if (verdict !== "accept") continue;

         // Preispunkt schreiben
         const inserted = await db.insert(pricePoints).values({
           productId: product.id, timestamp: now, source: offer.merchant,
           url: offer.url, price: offer.price, currency: offer.currency ?? "EUR",
           rawTitle: offer.rawTitle,
         }).returning();

         // Match-Status aktualisieren (Upsert-Logik nach source/url)
         await db.insert(matches).values({
           productId: product.id, source: offer.merchant, url: offer.url,
           lastSeen: now, decision: "accepted",
         });

         // Alert prüfen
         await maybeAlert(product, inserted[0]);
       }
     }
   }
   ```
2. **Dedupe/Upsert:** Damit derselbe Treffer nicht endlos neue `matches`-Zeilen erzeugt, vor dem Insert per `source`+`url` prüfen und ggf. nur `lastSeen` updaten. Preispunkte hingegen dürfen pro Lauf neu entstehen (das ist der Verlauf).
3. **Rate-Limiting:** Zwischen Queries kurze Pause; Anzahl Queries pro Spec begrenzen.

**DoD:** Manueller Aufruf von `runCheckForProduct` für das Winterreifen-Spec schreibt echte Preispunkte und löst bei Unterschreiten einen Alert aus.

---

## Phase 9 – Scheduler/Worker & Alerts

**Ziel:** Die Pipeline läuft automatisch periodisch; Alerts kommen aufs Handy.

**Hintergrund:** `node-cron` im **eigenen** Prozess (nicht in Next.js, damit es nicht an den Request-Lifecycle gekoppelt ist). ntfy: einfacher HTTP-POST an `https://ntfy.sh/<topic>`; Titel/Priorität/Tags über Header.

**Schritte:**

1. **`src/lib/notify/ntfy.ts`:**
   ```ts
   import { db } from "../../db";
   import { alerts, products, pricePoints } from "../../db/schema";
   import { parseSpec } from "../spec";

   export async function maybeAlert(
     product: typeof products.$inferSelect,
     pp: typeof pricePoints.$inferSelect,
   ) {
     const spec = parseSpec(product.specJson);
     if (!spec.priceThreshold) return;
     const unitPrice = pp.price; // ggf. an scope/quantity anpassen
     if (unitPrice > spec.priceThreshold.amount) return;

     const server = process.env.NTFY_SERVER ?? "https://ntfy.sh";
     await fetch(`${server}/${process.env.NTFY_TOPIC}`, {
       method: "POST",
       headers: { Title: `Preisalarm: ${product.title}`, Priority: "high", Tags: "tada" },
       body: `${unitPrice} ${pp.currency} bei ${pp.source ?? "?"}\n${pp.url ?? ""}`,
     });

     await db.insert(alerts).values({
       productId: product.id, pricePointId: pp.id, sentAt: new Date(), channel: "ntfy",
     });
   }
   ```
2. **`src/worker/index.ts`:**
   ```ts
   import "dotenv/config";
   import cron from "node-cron";
   import { db } from "../db";
   import { products } from "../db/schema";
   import { eq } from "drizzle-orm";
   import { runCheckForProduct } from "../lib/match/pipeline";

   async function runAllChecks() {
     const active = await db.select().from(products).where(eq(products.status, "active"));
     for (const p of active) {
       try { await runCheckForProduct(p); }
       catch (e) { console.error(`Check fehlgeschlagen für Produkt ${p.id}`, e); }
     }
   }

   // täglich 06:00
   cron.schedule("0 6 * * *", runAllChecks);
   console.log("Worker läuft. Warte auf Schedule…");

   if (process.argv.includes("--once")) runAllChecks().then(() => process.exit(0));
   ```
3. **Anti-Spam:** Vor dem Senden prüfen, ob für diesen Treffer/Preis kürzlich schon ein Alert ging (gegen `alerts` joinen), um Wiederholungen zu vermeiden.
4. **npm-Scripts** ergänzen:
   ```json
   {
     "scripts": {
       "dev": "next dev",
       "worker": "tsx src/worker/index.ts",
       "worker:once": "tsx src/worker/index.ts --once",
       "db:generate": "drizzle-kit generate",
       "db:migrate": "drizzle-kit migrate",
       "db:studio": "drizzle-kit studio"
     }
   }
   ```

**DoD:** `pnpm worker:once` verarbeitet alle aktiven Produkte; bei Unterschreitung kommt eine ntfy-Push-Nachricht aufs Handy; kein doppelter Alert beim erneuten Lauf.

---

## Phase 10 – UI (Liste, Detail, Preisverlauf, Chats)

**Ziel:** Bedienbare Oberfläche für alle Kernfunktionen.

**Schritte:**

1. **Produktliste (`app/page.tsx`):** alle Produkte mit Status (aktiv/pausiert), aktuell bester Preis, Button „Neues Produkt".
2. **Definitions-Chat (UI):** simples Chatfenster, das gegen `app/api/chat/route.ts` spricht; zeigt Rückfragen der KI und am Ende die Bestätigung des erzeugten Specs.
3. **Detailseite (`app/products/[id]/page.tsx`):**
   - **Preisverlauf-Chart** mit Recharts (`LineChart`): X = Zeit, Y = Preis, ggf. mehrere Linien je Händler.
   - **Aktuell beste Angebote** (Tabelle mit Händler, Preis, Link).
   - Schwelle bearbeiten, Produkt pausieren/aktivieren/löschen.
   ```tsx
   import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

   export function PriceHistory({ data }: { data: { ts: string; price: number }[] }) {
     return (
       <ResponsiveContainer width="100%" height={300}>
         <LineChart data={data}>
           <XAxis dataKey="ts" />
           <YAxis domain={["auto", "auto"]} />
           <Tooltip />
           <Line type="monotone" dataKey="price" dot={false} />
         </LineChart>
       </ResponsiveContainer>
     );
   }
   ```
4. **Review-Ansicht:** offene `review_items` listen; Antwort des Nutzers an `app/api/reviews/route.ts` schicken. Idealerweise verfeinert die Antwort das Spec dauerhaft.
5. **API-Routen** vervollständigen: `products` (GET/POST), `products/[id]` (GET/PATCH/DELETE).

> Hinweis: `better-sqlite3` ist ein natives Modul und muss in der **Node-Runtime** laufen (Route Handler sind das standardmäßig – keine Edge-Runtime für DB-Zugriff erzwingen).

**DoD:** Vollständiger Durchlauf per UI: Produkt im Chat definieren → erscheint in Liste → Worker (`worker:once`) füllt Preispunkte → Detailseite zeigt Verlauf → Schwelle greift → Alert.

---

## Lokaler Betrieb (zwei Prozesse)

- **Terminal 1:** `pnpm dev` (Next.js, UI + API)
- **Terminal 2:** `pnpm worker` (Scheduler) – oder zum Testen `pnpm worker:once`

Beide greifen über WAL auf dieselbe SQLite-Datei zu. Optional `concurrently` für einen kombinierten Start.

---

## Reihenfolge-Empfehlung & Meilensteine

1. **M1 – Daten fließen:** Phasen 0–3. SERP verstanden, DB steht.
2. **M2 – Definition funktioniert:** Phasen 4–5. KI erzeugt valides Spec.
3. **M3 – Matching steht:** Phasen 6–8. Ein Spec wird end-to-end zu Preispunkten.
4. **M4 – Automatisch + sichtbar:** Phasen 9–10. Worker + UI + Alerts.

Erst wenn M4 stabil läuft: an Erweiterungen denken.

---

## Test- & Verifikationsstrategie

- **SERP-Mock:** Die in Phase 2 gespeicherte echte Antwort als Fixture für Filter-/Pipeline-Tests verwenden (spart API-Calls und macht Tests deterministisch).
- **Filter-Unit-Tests:** Tabellarische Fälle (passt / passt nicht / unsicher) gegen `classifyOffer`.
- **Spec-Validierung:** Gültige und ungültige Specs gegen das Zod-Schema.
- **Pipeline mit `--once`:** manuell, bevor der Cron scharf gestellt wird.
- **Kostenkontrolle im Blick:** Während der Entwicklung Caching nutzen und Query-Zahl klein halten.

---

## Stolperfallen (vorab bekannt)

- **SERP-Feldnamen** weichen evtl. von den Annahmen ab → immer an echter Antwort verifizieren (Phase 2).
- **Preis pro Stück vs. pro Set** (gerade bei Reifen) → `quantity`/`scope` sauber im Spec und in der Alert-Logik behandeln.
- **SQLite + zwei Prozesse** ohne WAL → „database is locked". WAL + `busy_timeout` setzen (Phase 3).
- **LLM zustandslos** → bei jedem Chat-Turn vollständigen Verlauf inkl. `tool_result`-Blöcke mitsenden.
- **`max_tokens` ist Pflicht** bei jedem Anthropic-Call.
- **Edge-Runtime** für DB-Routen vermeiden (natives Modul `better-sqlite3`).
- **Alert-Spam** → vor Versand gegen `alerts` prüfen.
- **ToS:** keine Direktscrapes von Idealo/Geizhals; ausschließlich über die SERP-API.

---

## Spätere Erweiterungen (bewusst nicht im MVP)

- Multi-User + Auth (Datenmodell bereits dafür geschnitten → `userId`-Spalten ergänzen).
- E-Mail-Alerts (z. B. Resend) zusätzlich zu ntfy.
- Vertical-Scraper (Playwright) für einzelne, schlecht abgedeckte Shops.
- Migration SQLite → Postgres bei Mehrbenutzer-/Skalierungsbedarf.
- Erweiterte Analytik (saisonale Muster, Preisprognosen, „guter Preis"-Score).

---
