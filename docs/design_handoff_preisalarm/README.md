# Handoff: Preisalarm — Preiswächter (Price-Tracking Tool)

## Overview
Preisalarm is a personal, self-hosted price-tracking tool. Its differentiator vs. ordinary price watchers: it tracks not only **concrete products** (a specific SKU/model) but also **fuzzy categories with attributes** (e.g. "winter tyres 205/55 R16, Continental or Michelin, set of 4"). An **AI dialog** interrogates the user until the specification is unambiguous, a scheduled search collects offers, and **uncertain matches are surfaced to the user for review** instead of being silently accepted or rejected. Alerts fire via ntfy when a target price is reached.

The UI language is **German**. Keep all copy in German unless the target product decides otherwise.

## About the Design Files
The files in this bundle (`Preisalarm.dc.html`, `support.js`) are a **design reference created in HTML** — a working prototype that demonstrates the intended look, layout, copy, and interaction behavior. **They are not production code to copy directly.**

`Preisalarm.dc.html` is a single-file "Design Component": all markup uses inline styles, and all logic lives in one `class Component` at the bottom of the file whose `renderVals()` method produces every derived value, style string, and event handler the template binds to. `support.js` is a proprietary runtime for that format — **you do not need it and should not port it.** Read it only as a reference for behavior.

Your task is to **recreate these designs in the target codebase's existing environment** (React, Vue, Svelte, SwiftUI, etc.), using its established component library, styling system, routing, and data layer. If no codebase exists yet, choose an appropriate stack (a React + TypeScript SPA with a component library maps cleanly to this design) and implement there.

## Fidelity
**High-fidelity.** Final colors, typography, spacing, radii, copy, and interactions are all specified. Recreate the UI faithfully using the target codebase's primitives — but you are free to swap the flat inline styles for the codebase's design tokens/components where equivalents exist. The exact hex values, type scale, and spacing are documented below so you can match or map them.

## App Structure & Navigation

Persistent **left sidebar (240px)** + **main column** (top bar + scrollable content). The main area is a single-page view switcher keyed by a `screen` state value — there is no real URL routing in the prototype, but in production these should be **routes**:

- `dashboard` — overview (KPIs, attention list, goals, watchlist)
- `produkte` — product list/table with filters
- `neu` — new product via AI dialog (two-pane: chat + live spec)
- `detail` — single product detail (price chart, offers, spec, alarm)
- `review` — uncertain-match review queue
- `alarme` — history of fired alerts
- `einstellungen` — settings
- `onboarding` — 3-step first-run setup

Sidebar nav items: **Dashboard, Produkte, Review** (with a count badge), **Alarme**, divider, **Einstellungen**. The `detail` screen keeps **Produkte** highlighted as active. Below the nav, a **"Suche aktiv"** status pill with a pulsing green dot ("Zuletzt 14:32 · Nächste 18:00"). Top bar shows a page title + subtitle (per screen) and a primary **"Neues Produkt"** button (always visible, routes to `neu`).

> **Prototype-only affordance — do not ship:** on `dashboard`, `produkte`, `detail`, and `review` the top bar renders a "Zustand" (state) segmented switcher to preview loading/empty/error/variant states. This is a demo device; in production these states are driven by real data, not a manual toggle. The state matrices are documented per-screen below so you know every state that must exist.

---

## Screens / Views

### 1. Dashboard (`dashboard`)
Content max-width 1180px, padding 28px 30px.

**States** (must all exist): `default`, `loading` (skeletons), `empty` (no products yet), `error` (last search failed banner).

- **Error banner** (error state): red-tinted card (`#fdeeee` bg, `#f5c9c7` border, radius 11px), alert icon, text "**Letzte Suche fehlgeschlagen** — API-Limit erreicht (SerpApi). Nächster Versuch um 18:00.", and an "Erneut versuchen" button.
- **Empty state**: centered card, radius 16px, 64px vertical padding. 72px rounded-square icon tile (`#eef0fb` bg) with a search-clock icon. Heading "Noch keine Produkte", body copy, a 3-step inline legend (1 Definieren · 2 Tracken · 3 Alarm) using 24px numbered circles, and a primary "Neues Produkt" button.
- **Loading state**: skeleton shimmer blocks — a 4-column KPI row (104px tall) then two stacked blocks (200px, 240px).
- **KPI row** (default): 4-column grid, gap 16px. Each KPI is a clickable card (radius 14px, 17px 18px padding, subtle shadow) with a label, a colored status dot top-right, a 30px bold value, and a sub-caption. The four cards:
  1. "Aktive Produkte" — **12** — "+1 diese Woche" — blue dot `#4f5bd5` — → Produkte
  2. "Ziele erreicht" — **2** — "in den letzten 7 Tagen" — green dot; card has a green gradient bg `linear-gradient(180deg,#f3fbf6,#fff)` + border `#cfe9da`, value color `#1d7a52` — → Produkte
  3. "Offene Reviews" — **{reviewCount}** — "Prüfung nötig →" — amber dot `#f0b429`; amber gradient bg `linear-gradient(180deg,#fffaf0,#fff)` + border `#f0e0bd`, value color `#9a6a00` — → Review
  4. "Ersparnis-Potenzial" — **143 €** — "Differenz zu allen Zielen" — grey dot — → Produkte
- **"Aufmerksamkeit nötig"** section: header with "Alle Reviews →" link. A white card containing a list of rows (icon tile, title, sub, badge, chevron), each row hover `#fafafa`. Three seeded rows (Continental review, iPhone 13 "+6,9 %", Samsung OLED review) linking to Review or the product detail.
- **Two-column bottom** (1fr 1fr, gap 22px):
  - **"Zuletzt erreichte Ziele"**: stacked cards each showing title, timestamp, a mono green price (`#1d7a52`, 21px), "Ziel {target} · {delta}", and a "Zum Angebot ↗" link. Seeded: Sony WH-1000XM5 (268,99 €, Ziel 279 €, −3,6 %), Logitech MX Master 3S (79 €, Ziel 85 €, −7,1 %).
  - **"Watchlist-Snapshot"**: white card list; each row = title + short + a 62×22 SVG sparkline + mono price + colored delta. Sparkline/delta color: green if target reached, warm red `#c0563a`/`#d2693f` if price up, grey if down/flat.

### 2. Produkte (`produkte`)
**States**: `default`, `loading` (skeleton rows), `empty` (no products), `filtered` (filters yield 0 → "Keine Produkte für diesen Filter" with a "Filter zurücksetzen" button).

- **Filter bar** (wraps): a search input (magnifier icon, "Produkt suchen…"), **status filter chips** (Alle / Aktiv / Pausiert / Ziel erreicht / Review), spacer, **type chips** (Alle Typen / Konkret / Kategorie), and a **view toggle** (Tabelle / Karten). Chips: radius 8px, active state `#eef0fb`/`#4f5bd5`/border `#c7caf2`, inactive white.
- **Table**: white card, radius 14px. Header row is an 8-column CSS grid `2.4fr 1fr 1fr .95fr .75fr 1fr .85fr 34px`, gap 14px, uppercase 11.5px grey labels on `#fbfbfa`: Produkt · Status · Aktuell · Ziel · Delta · Verlauf · Geprüft · (menu).
- **Rows** (same grid): Product cell = title + a small type badge (Kategorie = violet `#eceaff`/`#5b4bcf`, Konkret = grey `#f0f0ec`/`#6b6b63`) + short text. Status badge (see Status tokens). Mono current price, mono grey target, colored delta %, a 74×24 SVG sparkline, "Geprüft" timestamp, and a kebab menu (⋮) opening a 170px popover: **Bearbeiten / Pausieren|Fortsetzen / Löschen** (red). Row bg tint: `ziel` → `#f6fbf8`, `pausiert` → `#fafafa` + opacity .62. Row click → detail; kebab click stops propagation.
- Client-side **filtering/sort**: status filter, type filter, text search on title; sort options `aktiv` (default order), `delta` (by |delta%| desc), `name` (locale compare). Sort UI is not wired to buttons in the prototype but the logic exists — expose a sort control in production.
- **Karten** view toggle exists in UI but the prototype only implements the table; build a card grid for parity.

### 3. Neues Produkt — AI Dialog (`neu`)
Two-pane grid `1.15fr .85fr`, gap 22px, height `calc(100vh - 150px)`, min 560px.

- **Left pane — chat**: header with a bot icon, "KI-Definition" / "Beschreibe vage — die KI fragt nach", and a "Neu starten" reset. Scrollable message list. **Empty state**: centered prompt "Was möchtest du überwachen?" + 3 suggestion buttons (✦ prefixed). Messages: AI bubbles left (`#f4f4f1`, bot avatar, top-left corner squared), user bubbles right (`#4f5bd5`, white text). AI bubbles may include **quick-reply chips** (bordered `#c7caf2`, blue text). A **typing indicator** (3 bouncing dots) shows while the AI "thinks" (~850ms). Bottom: input with send button; Enter submits.
- **Right pane — live spec**: header "Produkt-Spezifikation" + a type badge that updates ("wird erkannt…" → Kategorie/Konkret). Fields: **Titel** (text input), an **Attribute** group (Größe, Marken, Menge, Saison, Zustand) where each attribute shows either a green filled chip (`#f3f7f3`/`#d9ead9`) when known or an amber dashed "KI fragt noch nach" placeholder when not. **Preisziel** input. For category products, a **"Preis gilt"** Pro Stück / Pro Satz segmented toggle with an explanatory note. Footer: **"Produkt anlegen"** button, disabled until the dialog reaches its final step (`dStep >= 5`), with helper text while incomplete.
- **Scripted dialog flow** (the prototype fakes the AI with a fixed 5-step script for the winter-tyres example; in production this is a real LLM conversation that fills the spec incrementally):
  - Step 0 → recognizes "Winterreifen 205/55 R16", sets title/type/size, asks about brands (chips: Egal / Bestimmte auswählen).
  - Step 1 → if "Egal": sets "Alle Marken", asks quantity + per-unit vs per-set (chips: Pro Stück / Pro Satz). If "Bestimmte": prompts for comma-separated brands (→ step 2).
  - Step 2 → sets brands "Continental, Michelin, Goodyear", asks quantity + per-unit vs per-set.
  - Step 3 → sets `perSatz` from choice, quantity 4, asks target price.
  - Step 4 → fills price 480,00 €, quantity 4, saison Winter, zustand Neu; confirms full spec; enables create.
  - "Produkt anlegen" → navigates to detail (product A), fires a success toast, resets the dialog.
- Three seeded suggestions all start the same winter-tyres flow in the prototype.

### 4. Produkt-Detail (`detail`)
- Back link "← Alle Produkte".
- **Contextual banners** (state-driven): `reached` → green "🎉 Preisziel erreicht" with best offer + "Zum Angebot"; `paused` → grey "⏸ Tracking pausiert" + "Fortsetzen"; `few` → blue "Noch wenig Verlauf…" info.
- **Header card**: title, type badge, status badge, "{short} · zuletzt geprüft {checked}", and **Bearbeiten / Pausieren** buttons. Below, a **5-cell metric strip** (1px-gap grid on `#f1f1ee`): Bester Preis, Preisziel, Delta zum Ziel, Tiefstpreis, Händler (count: 6 for category, 4 for concrete). Mono values; green when reached, red delta otherwise.
- **Preisverlauf (price chart)** card: title + a range segmented control (7 T / 30 T / 90 T / Max). For **category** products, a **legend** of toggleable brand series (Continental `#4f5bd5`, Michelin `#2f9e6e`, Goodyear `#e08a1e`) — clicking strikes through and hides a series. SVG line chart (viewBox 760×250): faint y-gridlines, a **dashed green target line** (`#2f9e6e`, dasharray 5 4), one or more price paths (stroke 2.4). X-axis tick labels ("-N T"), and a "Ziel {price}" legend line. Chart data is procedurally generated; in production, plot real history — use a real charting lib. Series are computed from the selected range + visible legend.
- **Bottom two-column** (1.5fr 1fr, gap 20px):
  - **"Aktuelle Angebote"**: offer rows — match icon (✓ green `#e7f5ee`/`#1d7a52` or ⚠ amber for review), title, "{händler} · pro {unit} · {seen}", mono price, external-link icon. Category products show 4 offers (multiple brands/retailers); concrete products show 3 (same product, different shops).
  - **Right column**: a **"Spezifikation"** key/value card (category shows Größe/Marken/Menge/Saison/Zustand/Preis gilt/Intervall; concrete shows Typ/Zustand/Preisziel/Intervall) and an **"Alarm"** card — a working on/off toggle (blue `#4f5bd5` on / grey off, sliding knob), threshold = target, channel "ntfy", and a "Nur einmal alarmieren, bis der Preis wieder steigt" checkbox row.

### 5. Review (`review`)
**States**: `default` (queue), `empty` ("Alles geprüft ✅").

- Top row: explainer + a keyboard-hint (`A` akzeptieren, `X` verwerfen). *(Hint is shown; wire the actual keyboard shortcuts in production.)*
- **Review cards** (stacked, gap 16px). Each: amber header ("⚠ Review für {product}" — product is a link to detail). Body is a 2-column grid:
  - Left: candidate = 64px striped image placeholder + candidate title + "{händler} · {unit}" + mono price. Below, an amber "KI unsicher" box with the reason text.
  - Right: **"Spec-Abgleich"** rows — each `{attr} | {comparison} | ✓/⚠` (✓ green when matched, ⚠ amber when mismatched).
  - Footer: **"Passt — akzeptieren"** (green), **"Passt nicht"** (outline), spacer, **"Spec anpassen"** (→ neu). Deciding removes the card from the queue, decrements the Review badge, and fires an undo-able toast ("Treffer akzeptiert — fließt in den Preisverlauf" / "Treffer verworfen").
- Three seeded reviews: Continental TS860 (load index 91 vs 94), Samsung S90D vs S90C (model year), De'Longhi espresso (brand still open).

### 6. Alarme (`alarme`)
Grouped lists (Heute / Diese Woche / Älter). Each alert row: green bell icon tile, title, "Ziel {target} · {händler} · {channel} · {time}", an availability badge ("verfügbar" green / "evtl. abgelaufen" amber), a mono green price + green delta, external-link icon. Row → detail or produkte. Seeded with 5 fired alerts across the three groups.

### 7. Einstellungen (`einstellungen`)
Max-width 780px. Four cards:
- **Allgemein**: 2×2 grid of faux-select fields (Standardwährung "Euro (€)", Sprache "Deutsch", Such-Intervall "2× täglich", Region "Deutschland"). *(Rendered as static selects with a ▾ glyph — wire real dropdowns.)*
- **Datenquellen & API**: SerpApi key with masked value + **Anzeigen/Verbergen** toggle; a usage quota bar ("38 / 100 Suchen", blue fill, "Zurücksetzung am 1. des Monats"); LLM key (Claude, masked); two model selects (Definition / Verifikation → "Claude Sonnet").
- **Benachrichtigungen**: ntfy Topic ("preisalarm-7x9k2") + Server ("ntfy.sh"); a "Ruhezeiten" toggle row (22:00–07:00, on); a **"Test senden"** button (fires a toast).
- **Gefahrenzone** (red-bordered): Export CSV / Export JSON / **Alle Daten löschen** (red).

### 8. Onboarding (`onboarding`)
Max-width 580px, centered. 3-segment progress bar. Card with "Schritt {n} von 3":
1. "Willkommen beim Preiswächter" — intro + 3 feature rows (◎ Fuzzy-Kategorien, ✦ KI-Dialog, ✓ Review statt Raten).
2. "Zugänge hinterlegen" — SerpApi key + LLM key (both shown as valid ✓) + ntfy Topic; each field has a "Wo bekomme ich den?" link; every step is skippable.
3. "Erstes Produkt anlegen" — a suggestion card ("Winterreifen in meiner Größe") that jumps into the AI dialog pre-seeded.
- Footer: Zurück (from step 2), spacer, Überspringen (→ dashboard), primary Weiter/Fertig.

---

## Interactions & Behavior
- **Navigation**: sidebar + top-bar buttons set the active screen; `detail` keeps Produkte active.
- **Toasts**: dark pill bottom-right (`#26261f`), green check icon, message, optional **"Rückgängig"** (undo) action. Auto-dismiss after ~3.4s (clear any prior timer first). Slide-up entrance animation.
- **AI dialog**: ~850ms simulated typing delay before each AI reply; typing dots animation; quick-reply chips advance the scripted flow; Enter submits the input; "Neu starten" resets to step 0 with an empty spec.
- **Review decisions**: remove card, update badge, undo-able toast. Wire `A`/`X` keyboard shortcuts.
- **Detail chart**: range control and per-series legend toggles recompute the plotted lines.
- **Alarm toggle & key show/hide**: local boolean state toggles.
- **Product table**: kebab menu open/close (one at a time), pause/delete fire toasts, row → detail.
- **Animations**: `pa-in` (fade+rise .3s) on screen enter; `pa-pulse` on the "Suche aktiv" dot; `pa-shimmer` on skeletons; `pa-typing` on chat dots; `pa-toast` on toast; toggle knob transitions .15s. Nav hover/background transitions .12s.

## State Management
Prototype holds everything in one component's `state`. In production, split into route state + data store. Key state:
- `screen` — active view (→ router).
- `dashState` / `pState` / `dpState` / `revState` — per-screen display state (loading/empty/error/variant). **Demo-only toggles** — in production these are derived from fetch status and data, not user-set.
- Product list filters: `pFilter`, `pType`, `pView`, `pSort`, `pSearch`, `pMenu` (open kebab id).
- `detailId`, `dpRange` (chart range), `legend` (visible brand series), .
- AI dialog: `dStep`, `dMsgs` (chat log), `dTyping`, `dInput`, `spec` (titel/typ/groesse/marken/menge/saison/zustand/preisziel), `perSatz`.
- `reviews` (open review ids), `toast`, `obStep`, `showKey`, `alarmOn`.

### Data model (per product)
`{ id, title, type: 'konkret'|'kategorie', short, status: 'aktiv'|'ziel'|'pausiert'|'review'|'definition', current (number|0), target (number|0), unit, haendler, checked (string), vals (number[] price history) }`. Derived: `reached = current>0 && current<=target`, `deltaPct = (current-target)/target*100`, formatted strings, and a sparkline path string.

### Data fetching (production)
- Scheduled price search per product (prototype references **SerpApi**, ~2×/day, 100-search monthly quota).
- **LLM (Claude)** calls: one for spec definition (the dialog), one for match verification (deciding confident vs. review). Two configurable models.
- **ntfy** push for alerts (topic + server configurable, quiet hours).
- Persist history to a local DB; expose CSV/JSON export and full wipe.

## Design Tokens

**Colors**
- Background: `#f6f6f3`; sidebar `#fbfbfa`; cards `#fff`.
- Text: primary `#26261f` / `#1c1c1a`; secondary `#55554e` / `#6b6b63`; muted `#8c8c84` / `#9a9a90` / `#a8a8a0`.
- Borders / dividers: `#ececea`, `#f1f1ee`, `#f4f4f1`, `#e2e2dc`.
- **Primary (indigo)**: `#4f5bd5`; hover `#4350c4`; tint bg `#eef0fb`; tint border `#c7caf2`; deep `#5b4bcf`; violet tint `#eceaff`.
- **Success (green)**: `#2f9e6e` / `#1d7a52` / `#3a8a63`; tint `#e7f5ee`, `#dcf3e6`, `#f3fbf6`, `#f5fbf7`; border `#cfe9da`, `#bfe6cf`, `#d9ead9`.
- **Warning (amber)**: `#f0b429` / `#bb8a1a` / `#9a6a00` / `#d9a514`; tint `#fdf2da`, `#fffaf0`, `#fdf6e3`, `#fffaf0`; border `#f0e0bd`, `#ecd9a4`, `#f0e2b8`.
- **Danger (red)**: `#c0392b` / `#a23a30`; tint `#fdeeee`; border `#f5c9c7`, `#f0c9c5`, `#f0d0cc`.
- **Price-up warm red**: `#c0563a` / `#d2693f`.
- Chart series: Continental `#4f5bd5`, Michelin `#2f9e6e`, Goodyear `#e08a1e`.

**Typography**
- UI font: **Plus Jakarta Sans** (weights 400/500/600/700/800). Numeric/mono: **JetBrains Mono** (400/500/600) — used for all prices, keys, technical values.
- Scale (px): page title 17/700; card/section heads 14–15/700; KPI value 30/700 (letter-spacing −.03em); metric values 17–21/600 mono; body 13.5–14; secondary 12–12.5; captions 11–11.5; uppercase labels 11–12/700 (letter-spacing .03–.05em). Onboarding H1 24/800.
- Antialiased; headings use letter-spacing −.01 to −.03em.

**Spacing / radius / shadow**
- Sidebar width 240px; top bar 60px; content max 1180px (settings/onboarding narrower).
- Radii: chips/inputs 8–9px; buttons 9–11px; cards 14–16px; onboarding card 18px; pills/badges 5–7px; toggles 13px.
- Card shadow: `0 1px 2px rgba(0,0,0,.03)`; primary button `0 2px 8–10px rgba(79,91,213,.28–.3)`; popover `0 8px 24px rgba(0,0,0,.12)`; toast `0 8px 28px rgba(0,0,0,.25)`.
- Custom scrollbar: 10px, thumb `#dcdcd6`.

**Status badge tokens** `[label, text, bg]`
- aktiv → `['Aktiv', '#1d7a52', '#e7f5ee']`
- ziel → `['Ziel erreicht', '#1d7a52', '#dcf3e6']`
- pausiert → `['Pausiert', '#7d7d74', '#efefec']`
- review → `['Review', '#9a6a00', '#fdf2da']`
- definition → `['In Definition', '#5b4bcf', '#eceaff']`

## Assets
- **No raster assets.** All icons are inline SVG (Lucide-style, 1.8–2.4 stroke) — replace with the codebase's icon set (search, box, receipt/review, bell, gear, chevrons, external-link, check, alert-triangle, bot, send, info). A few small emoji glyphs are used decoratively (🎉 ⏸ ⚠ ↗ ✦ ◎ ✓ ✂ ⋮).
- Product images are **striped placeholders** ("Produkt-bild") — wire real product thumbnails from the search results.
- Fonts from Google Fonts (Plus Jakarta Sans, JetBrains Mono).

## Files
- `Preisalarm.dc.html` — the complete design prototype (all 8 screens, inline-styled markup + a single `Component` logic class with all data, styles, and handlers).
- `support.js` — proprietary runtime for the prototype's format. **Reference only; do not port.**

To view the prototype, open `Preisalarm.dc.html` in a browser. Use the "Zustand" switcher in the top bar to preview each screen's states.
