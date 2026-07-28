## Context

The data layer is complete and seeded; nothing renders it. This change adds the Next.js application and the first three screens, reading the SQLite database directly.

Two constraints shape almost every decision:

**The database driver is native.** `better-sqlite3` cannot run in the browser or in an Edge runtime. In an App Router application, where the default is server components and the boundary is easy to cross by accident, this is not a footnote — it decides where data fetching lives, what components may be interactive, and what crosses between them.

**There is no worker yet.** Everything on screen comes from `pnpm db:seed`. The design documents describe a running system with live search status and fired alerts; rendering those states as though they were real would be inventing data. Where the prototype shows `Zuletzt 14:32 · Nächste 18:00`, this change must show that automatic search is not running.

The design handoff is high-fidelity and settled: exact colours, type scale, radii and copy. This change transcribes it into the codebase's own primitives, as the handoff itself instructs.

## Goals / Non-Goals

**Goals:**

- Three screens rendering real stored data, styled to the handoff.
- Design tokens defined once, in the Tailwind theme.
- A presentation layer where converting stored minor units to a formatted string happens in exactly one place.
- Unit labelling (per item vs. per set) on every category price, on every screen.
- The server/client boundary established correctly on the first three screens.
- Honest states throughout: no fabricated worker status, no placeholder history, no controls that look editable and are not.

**Non-Goals:**

- Any write path. No pausing, deleting, editing, or answering reviews. This change renders.
- The AI definition chat, review queue, alarms, settings, onboarding.
- Responsive and mobile layouts. The handoff scopes this to desktop.
- Authentication. Single user, local.
- Real-time updates. The page reflects the database at request time.

## Decisions

### Server components read the database; client components receive props

Data access lives in server components and is passed down as plain serializable data. Interactivity — filters, the chart range selector, the sort control — lives in small client components that never import anything reaching the driver.

*Why:* it is the only arrangement the native driver permits, and the failure mode is nasty: importing a server-only module into a client component surfaces as an opaque bundler error, often far from the offending import. Establishing the split on three screens is much cheaper than retrofitting it across eight.

*Which invariant this protects:* the Node-runtime constraint recorded in CLAUDE.md, which so far has been a note rather than something the code enforces.

*Alternative considered:* API route handlers with client-side fetching throughout. Rejected — it adds a serialization boundary and a loading state to every screen for no benefit in a local single-user tool, and it makes the first render slower rather than faster.

### View models built server-side, not in components

Screens receive prepared view models — formatted price, delta, target-reached flag, sparkline series, unit label — from builders under `src/lib/view/`.

*Why:* the domain rules that make a price meaningful (which basis the threshold uses, whether the unit resolved, whether a delta may be shown) are the same rules the matching layer applies. Computing them in JSX would duplicate them per component and guarantee that one surface eventually disagrees with another about what a product's price is. It also makes them testable without rendering anything.

*Alternative considered:* formatting helpers called from components. Rejected — helpers make formatting consistent but leave *which* value to format decided per component, which is where the per-unit/per-set trap actually bites.

### One formatting boundary for money

`fromMinorUnits` is called only inside the view-model builders. No component receives a raw stored integer.

*Why:* the risk the integer-cents decision introduced is a `49800` rendered to the user. Making the conversion part of building a view model means a component physically cannot render the raw value, because it never has it.

### Unit label is part of the price, not an optional adornment

The view model exposes price and unit label as one value object, and the price component renders both.

*Why:* the spec requires a unit label wherever a multi-quantity price appears. If the label is a separate optional prop, it will be omitted somewhere — most likely in a compact surface like the watchlist row, which is exactly where a wrong reading is most plausible. Binding them together makes omission impossible rather than discouraged.

```
  PriceView {
    formatted:  "512,40 €"
    unitLabel:  "für 4 Stück"   ← not optional for quantity > 1
    basis:      "total"
  }
```

### Unresolved offers render as unresolved, never as a price

An offer whose unit resolution returned `unknown` gets no per-unit price, no delta, and no target-reached state — it is marked as needing review.

*Why:* this is the project's "on doubt, ask" invariant reaching the surface. The whole point of the `unknown` verdict is that the number is not comparable; presenting it as a price would undo two changes' worth of care at the last step.

### Recharts for the chart

*Why:* it is the concept document's choice, it composes as React components, and the price history is a small dataset where its performance profile is irrelevant.

*Cost:* Recharts requires a client component, so the chart's data must cross the server/client boundary as serializable props. That is a constraint on shape — plain arrays of numbers and strings, no Date objects — but not a problem.

*Alternative considered:* hand-rolled SVG, as the prototype does. Rejected for the main chart: the range selector, tooltips and multi-series legend are real work. Retained for **sparklines**, which are a static path with no interaction and do not justify pulling a chart library into a table row.

### Sparklines as server-rendered SVG paths

The sparkline path string is computed in the view-model builder and rendered as inline SVG in a server component.

*Why:* a watchlist row's sparkline has no interaction. Server-rendering it keeps the table entirely server-side, which keeps the whole list screen free of client components except the filter bar.

### Fonts self-hosted

Plus Jakarta Sans and JetBrains Mono are bundled rather than fetched from Google Fonts.

*Why:* a locally hosted single-user tool should not depend on an external CDN to render correctly, and it should not phone home on every page load. The handoff names Google Fonts because the prototype is a standalone HTML file.

### Filters in the URL

Filter, search and sort state live in URL search parameters, applied server-side.

*Why:* it keeps the table a server component, makes a filtered view linkable and survivable across reload, and avoids duplicating filter logic on both sides. The prototype holds this in component state because it has no router.

*Cost:* each filter change is a server round trip. On a local SQLite database with a handful of products, that is imperceptible.

## Risks / Trade-offs

**An accidental server-only import into a client component** → Surfaces as an opaque bundler error rather than a clear message, and can appear long after the mistake. Mitigation: client components live in a clearly separated location, receive only plain data, and the boundary is checked as an explicit task rather than assumed.

**Seed data is mistaken for real behaviour** → Screens will look like a working tracker while nothing updates them. Mitigation: the worker-status indicator states plainly that automatic search is inactive. This is why fabricating "Zuletzt 14:32" would be actively harmful rather than merely inaccurate.

**Charting the wrong basis** → Plotting raw stored prices against a total-scope target line silently compares per-item prices with per-set targets — the product's core trap, rendered. Mitigation: the chart consumes view-model values already reduced to the target's basis, and a scenario covers exactly this case.

**Design-token drift** → With high-fidelity specified colours it is tempting to paste a hex value into a component. Mitigation: tokens go in the Tailwind theme; a literal colour in a component is a review finding.

**Scope creep into the unbuilt screens** → Sidebar entries for Review and Alarme invite building them, and the seed data even contains one of each. Mitigation: entries are explicitly marked unavailable, and a spec requirement forbids them navigating to broken routes.

**Next.js pulls in a large dependency tree** → Longer installs, more version-pin surface, and this project has already hit two Node-20 incompatibilities. Mitigation: pin the major version, verify the dev server starts before building anything on top, and record anything that touches the machine outside the project.

## Migration Plan

Additive: no existing module changes, no schema change, no data migration. The database is read, never written.

A useful first run needs `pnpm db:seed`; without it the screens render their empty states, which is correct behaviour and worth seeing at least once.

Rollback is deleting the `app/` tree and the UI dependencies. Nothing else depends on this change.

## Open Questions

- **Where does "current price" come from once the worker exists?** Right now it is the newest price point per product. Once offers are re-measured daily, "newest" and "best" diverge, and the watchlist arguably wants the best current offer rather than the most recent measurement. Deferred until the pipeline produces real data.
- **Should the detail chart show one line per merchant or a best-price envelope?** The handoff shows multiple brand series for category products. Seed data has a single merchant per product, so the question is not yet decidable from real data. Starting with one line.
- **How is "last checked" derived before a worker exists?** Currently the newest price point's timestamp, which is really "last measured". They diverge once a run finds nothing — a run happened, but no point was written. Needs a per-product run record, which belongs with the worker change.
