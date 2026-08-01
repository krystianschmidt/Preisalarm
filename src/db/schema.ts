/**
 * Database schema — the five entities from the concept's data model.
 *
 * Two conventions worth knowing before reading:
 *
 * - **Money is stored as integer minor units** (cents), not as `real`. This
 *   departs from the implementation plan deliberately; see
 *   `src/lib/price/money.ts` for why.
 * - **The specification is stored serialized**, in `products.spec_json`. Only
 *   the fields that are queried independently (title, type, threshold, status)
 *   are lifted into columns. Decomposing a nested, evolving shape with
 *   open-ended attribute maps into relational columns would mean a migration
 *   every time the definition chat learns a new slot.
 */
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const products = sqliteTable("products", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  type: text("type", { enum: ["concrete", "category"] }).notNull(),
  /** The full Zod-validated specification. Never read without parseSpec(). */
  specJson: text("spec_json").notNull(),
  /** Integer minor units. Null when the product is tracked without alerting. */
  thresholdAmount: integer("threshold_amount"),
  thresholdScope: text("threshold_scope", { enum: ["per_unit", "total"] }),
  currency: text("currency").notNull().default("EUR"),
  /** Whether the scheduler should check this product at all. */
  status: text("status", { enum: ["active", "paused"] })
    .notNull()
    .default("active"),
  /**
   * Whether reaching the target should notify. Deliberately separate from
   * `status`: overloading that with a third value would silently change which
   * of its two meanings — "check it" and "notify me" — every existing
   * `status = 'active'` query gets.
   *
   * Suppression is asymmetric: a paused product never alerts regardless of
   * this flag, but alerting off still tracks.
   */
  alertsEnabled: integer("alerts_enabled", { mode: "boolean" })
    .notNull()
    .default(true),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

/**
 * Append-only. A new measurement of the same offer creates a new row rather
 * than overwriting the previous one — the sequence IS the price history.
 */
export const pricePoints = sqliteTable(
  "price_points",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    timestamp: integer("timestamp", { mode: "timestamp" }).notNull(),
    /** Merchant name as reported by the search provider. */
    source: text("source"),
    url: text("url"),
    /** Integer minor units — the offer's own price, as published. */
    price: integer("price").notNull(),
    currency: text("currency").notNull().default("EUR"),
    /** The offer title exactly as the merchant published it. */
    rawTitle: text("raw_title"),
    /**
     * Items the price covered, from price-unit resolution. Null when the
     * verdict was unknown. Stored so a historical chart does not re-derive
     * resolution for every point — and so a later rule change cannot silently
     * rewrite history.
     */
    bundleCount: integer("bundle_count"),
    /**
     * Why the unit could not be resolved, when it could not. Null both for
     * resolved offers and for rows written before this column existed —
     * the view distinguishes those two cases rather than inventing a reason.
     *
     * Stored rather than recomputed for the same reason as `bundleCount`: a
     * later rule change must not silently rewrite what a past measurement
     * meant.
     */
    unresolvedReason: text("unresolved_reason"),
  },
  (table) => [
    index("price_points_product_time_idx").on(table.productId, table.timestamp),
  ],
);

/**
 * One row per product and offer URL. Seeing a known offer again updates
 * `lastSeen` and leaves the decision intact — without this, a daily run
 * re-reviews and re-alerts the same offer forever.
 */
export const matches = sqliteTable(
  "matches",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    source: text("source"),
    url: text("url").notNull(),
    lastSeen: integer("last_seen", { mode: "timestamp" }).notNull(),
    decision: text("decision", { enum: ["accepted", "rejected"] }).notNull(),
    /**
     * How many items this offer's price covers — but only when a *user* said
     * so while answering a review. Null means "resolve it the usual way", and
     * must never be read as a count.
     *
     * It lives here rather than being derived from the newest price point
     * because a price point is a measurement, not configuration: deleting or
     * backfilling history would otherwise silently change how future
     * measurements of this offer are interpreted.
     */
    bundleCount: integer("bundle_count"),
  },
  (table) => [
    // Deduplication enforced by the database, not by convention.
    uniqueIndex("matches_product_url_unique").on(table.productId, table.url),
  ],
);

export const reviewItems = sqliteTable(
  "review_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /** The candidate offer, serialized. */
    candidateJson: text("candidate_json").notNull(),
    /**
     * The question to put to the user, in German.
     *
     * Kept as stored rather than regenerated at read time: the screen must
     * show what was actually asked, not what today's wording would produce.
     */
    question: text("question").notNull(),
    /**
     * The discriminant of the `UncertainReason` that caused this item.
     *
     * Prose cannot be compared. Grouping the offers of an under-specified
     * product, and telling one question apart from another, both need the
     * machine-readable value — storing only `question` and parsing it back is
     * the defect shape this codebase already shipped once.
     *
     * Null for items written before this column existed; such an item is still
     * readable and answerable, it just cannot be grouped.
     */
    reasonRule: text("reason_rule"),
    /** The rest of the reason, serialized. Null when the rule carries no payload. */
    reasonDetail: text("reason_detail"),
    status: text("status", { enum: ["open", "resolved"] })
      .notNull()
      .default("open"),
    /**
     * What the user decided. Null while open.
     *
     * `spec-amended` is not a verdict on the offer: it records that the
     * question was about the specification and was answered by changing it.
     */
    decision: text("decision", {
      enum: ["confirmed", "rejected", "spec-amended"],
    }),
    decidedAt: integer("decided_at", { mode: "timestamp" }),
    /**
     * The match rule this answer added, if the user chose to generalise it.
     *
     * Stored so undo can remove that rule and nothing else. Without it, a
     * withdrawn answer would leave the filter still auto-deciding offers on
     * grounds the user retracted — invisible, because a learned rule shows up
     * only as offers that quietly stop appearing.
     */
    learnedToken: text("learned_token"),
    /**
     * The price point a confirmation wrote, so taking the answer back removes
     * exactly that row.
     *
     * Deliberately a reference rather than a lookup by product, URL and
     * timestamp: undo must not be able to delete a measurement it did not
     * create, and a derived match would be one coincidence away from doing so.
     *
     * **No `onDelete` clause, and that is not an oversight.** SQLite cannot add
     * a foreign key with a clause via `ALTER TABLE`, so declaring one here
     * would describe a constraint the migration does not actually create — the
     * generated SQL silently drops it. The constraint is therefore immediate:
     * anything deleting a referenced price point MUST clear this column first,
     * which `reopenReviewItem` does and a test enforces.
     */
    pricePointId: integer("price_point_id").references(() => pricePoints.id),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [index("review_items_status_idx").on(table.status)],
);

export const alerts = sqliteTable(
  "alerts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    pricePointId: integer("price_point_id")
      .notNull()
      .references(() => pricePoints.id, { onDelete: "cascade" }),
    sentAt: integer("sent_at", { mode: "timestamp" }).notNull(),
    channel: text("channel").notNull(),
    /**
     * The threshold the decision actually compared against, in minor units.
     *
     * Everything else on this row is immutable — the price point is a
     * measurement, the timestamp is a fact — but the threshold lives in
     * `products.spec_json` and `updateThreshold` rewrites it whenever the user
     * edits a target. Without a copy taken at the moment of the decision, the
     * only way to explain a past alert is to read configuration that may since
     * have changed, which turns a record into a guess.
     *
     * Nullable because rows written before this column genuinely do not have
     * the value. Null means unknown and must never be filled in from the
     * product's current target.
     */
    thresholdAmount: integer("threshold_amount"),
    thresholdScope: text("threshold_scope", { enum: ["total", "per_unit"] }),
    /**
     * The value that was actually compared against the threshold, in minor
     * units — `decideAlert`'s `comparisonValue`.
     *
     * Not derivable from the price point afterwards: turning a listed price
     * into a comparable one needs the offer's bundle count *and* the
     * specification's `quantity`, and quantity is as editable as the
     * threshold. Storing the threshold alone would leave the delta
     * reconstructable only from configuration that may have moved.
     *
     * This is the number the decision used, not a formatted string and not a
     * delta — the delta is derived from this and the threshold, which are the
     * two inputs the comparison actually had.
     */
    comparisonValue: integer("comparison_value"),
    /**
     * How many items the user wanted, from the specification the decision read.
     *
     * The third editable input, and the one that decides what the two amounts
     * above *mean*: with `scope: "total"` and quantity 4, «480 €» is the price
     * of a set, and the same number relabelled «pro Stück» is a different claim
     * by a factor of four. Storing the threshold without it would leave the
     * record's numbers correct and their labels borrowed from configuration.
     *
     * Raw, like the other two — the label is derived at read time, so a wording
     * change does not need a migration.
     */
    quantity: integer("quantity"),
  },
  (table) => [
    index("alerts_product_idx").on(table.productId),
    // Answers "did we already announce this price point?" without a scan.
    uniqueIndex("alerts_price_point_unique").on(table.pricePointId),
  ],
);

/**
 * One row per pipeline run — what the worker did, surviving the process.
 *
 * The run summary was already careful: it collects failures instead of
 * throwing, on the grounds that a scheduled run has nobody watching. That trade
 * only holds if something reads the outcome, and until now the only reader was
 * a terminal. A worker started by a service manager, or one whose window was
 * closed, produced the summary and lost it.
 *
 * **The row is written when the run starts, not when it ends.** A row written
 * only on success is missing in exactly the case worth seeing — a crash, a
 * kill, a machine that slept — and "no row" is indistinguishable from "the
 * worker never started", which is the confusion this table exists to end.
 */
export const runs = sqliteTable(
  "runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    startedAt: integer("started_at", { mode: "timestamp" }).notNull(),
    /** Null while the run is in progress, and on a run that never finished. */
    finishedAt: integer("finished_at", { mode: "timestamp" }),
    /**
     * How the run ended. Null means it is still going.
     *
     * An explicit value rather than an inference from `finishedAt`: absence
     * answers "did it finish", not "why not", and those are different
     * questions with different consequences on screen. A run interrupted by a
     * kill and one still running both lack a finish time and mean opposite
     * things about the worker.
     */
    outcome: text("outcome", { enum: ["completed", "interrupted"] }),
    /** The counts from `RunSummary`. Null until the run completes. */
    searchesUsed: integer("searches_used"),
    offersSeen: integer("offers_seen"),
    pricePointsCreated: integer("price_points_created"),
    matchesRecorded: integer("matches_recorded"),
    reviewItemsCreated: integer("review_items_created"),
    duplicatesSkipped: integer("duplicates_skipped"),
    alertsSent: integer("alerts_sent"),
    budgetExhausted: integer("budget_exhausted", { mode: "boolean" }),
    /**
     * How many products the budget never reached.
     *
     * A count rather than the ids: the ids answer "which ones", which is only
     * useful during the run that skipped them — by the next run the list has
     * moved on. The count answers "was this run truncated, and by how much",
     * which stays true.
     */
    unprocessedCount: integer("unprocessed_count"),
  },
  (table) => [
    // Answers "what did the worker last do?" without a scan.
    index("runs_started_idx").on(table.startedAt),
  ],
);

/**
 * One row per failure, not a serialized list on the run.
 *
 * The question worth asking is not "did something fail" but "which product
 * fails every night" — and that needs failures to be counted, grouped and
 * compared across runs. Storing the formatted report and parsing it back is the
 * defect shape this codebase already shipped once, in `review_items`.
 */
export const runFailures = sqliteTable(
  "run_failures",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    runId: integer("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    /**
     * Deliberately **not** a foreign key to `products`.
     *
     * A failure often concerns a product that was afterwards deleted, and a
     * cascade would erase the record of what went wrong at the moment somebody
     * cleaned up. The id is kept for grouping while the product exists; the
     * title below is what makes the row readable once it does not.
     */
    productId: integer("product_id"),
    /** Copied at write time, so the failure can still name what failed. */
    productTitle: text("product_title").notNull(),
    /** Absent when the failure was not tied to a single query. */
    query: text("query"),
    message: text("message").notNull(),
  },
  (table) => [
    index("run_failures_run_idx").on(table.runId),
    // "How often has this product failed?" without a scan.
    index("run_failures_product_idx").on(table.productId),
  ],
);

/**
 * The one worker process allowed to use this database.
 *
 * This is process coordination, not worker status for the UI: a row can
 * survive a hard crash, so every contender still has to establish whether the
 * recorded PID exists before it can rely on the claim. The opaque token fences
 * cleanup — an old handle can never delete a successor's ownership.
 */
export const workerOwnership = sqliteTable(
  "worker_ownership",
  {
    singleton: integer("singleton").primaryKey().notNull(),
    pid: integer("pid").notNull(),
    ownerToken: text("owner_token").notNull(),
    acquiredAt: integer("acquired_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    check("worker_ownership_singleton_check", sql`${table.singleton} = 1`),
  ],
);

export type ProductRow = typeof products.$inferSelect;
export type NewProductRow = typeof products.$inferInsert;
export type PricePointRow = typeof pricePoints.$inferSelect;
export type NewPricePointRow = typeof pricePoints.$inferInsert;
export type MatchRow = typeof matches.$inferSelect;
export type ReviewItemRow = typeof reviewItems.$inferSelect;
export type AlertRow = typeof alerts.$inferSelect;
export type RunRow = typeof runs.$inferSelect;
export type RunFailureRow = typeof runFailures.$inferSelect;
export type WorkerOwnershipRow = typeof workerOwnership.$inferSelect;
