/**
 * Database schema — products with everything found for them, what the worker
 * records about its runs, and what app and worker tell each other.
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

import { ALERT_KINDS, ALERT_MODES } from "@/lib/alert/kinds";
import { SEARCH_INTERVALS } from "@/lib/schedule";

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
  /**
   * Whether the scheduler should check this product at all. `done` is the end
   * of it: it was bought, and only its history is still of interest.
   */
  status: text("status", { enum: ["active", "paused", "done"] })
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
  /**
   * - `once`       one message, until the price has been above the target again
   * - `every-new`  one about everything that newly fits, advertisements too
   */
  alertMode: text("alert_mode", { enum: ALERT_MODES })
    .notNull()
    .default("once"),
  /** Whether a new lowest price is worth a message, with a target or without. */
  alertOnLow: integer("alert_on_low", { mode: "boolean" })
    .notNull()
    .default(false),
  /** From which fall below the usual price on, in percent. Null: never. */
  alertOnFall: integer("alert_on_fall"),
  /** Which of the planned runs search this product. Searches cost quota. */
  searchInterval: text("search_interval", { enum: SEARCH_INTERVALS })
    .notNull()
    .default("every-run"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  /** When it was bought. Set exactly while the status is `done`. */
  boughtAt: integer("bought_at", { mode: "timestamp" }),
  /** What was paid for the whole quantity, in minor units. Null: not said. */
  boughtPrice: integer("bought_price"),
  boughtFrom: text("bought_from"),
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
    /**
     * Integer minor units — what had to be paid, with shipping where the source
     * stated it.
     */
    price: integer("price").notNull(),
    /** How much of `price` is shipping. Null where nobody said. */
    shipping: integer("shipping"),
    /** Null for a measurement from before this was recorded. */
    secondHand: integer("second_hand", { mode: "boolean" }),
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
    /**
     * When the user judged this measurement wrong, or null while it counts.
     *
     * **Marked, never deleted** — and the schema is the reason, not a
     * preference. `alerts.price_point_id` is `NOT NULL ON DELETE CASCADE`, so
     * removing a measurement that triggered an alert removes the record that
     * a notification was sent, on a screen whose whole premise is that its
     * entries are immutable and are never rebuilt from today's data.
     * `review_items.price_point_id` compounds it: it has no `ON DELETE`
     * clause at all, deliberately, because SQLite cannot add one via
     * `ALTER TABLE`.
     *
     * The distinction it preserves is the one this project keeps drawing: a
     * measurement that happened is a fact, and that it was wrong is a
     * judgement about that fact. An interrupted run contributes *nothing*
     * rather than zero; a product a run never reached gets *no record* rather
     * than a row of zeros; a withdrawn measurement is marked rather than
     * erased.
     *
     * Null means it counts. Every row written before this column existed
     * therefore counts exactly as it did, and no backfill is possible —
     * nothing ever recorded which past measurements were wrong.
     */
    disregardedAt: integer("disregarded_at", { mode: "timestamp" }),
    /**
     * One of `DISREGARD_REASONS`, or `RULED_OUT`. Null exactly when
     * `disregardedAt` is.
     */
    disregardedReason: text("disregarded_reason"),
  },
  (table) => [
    index("price_points_product_time_idx").on(table.productId, table.timestamp),
  ],
);

/**
 * Why a measurement was withdrawn — a closed set, not free text.
 *
 * A stored string is displayed and kept indefinitely, so free text would need
 * redaction handling it otherwise does not; and prose cannot be grouped, which
 * is the property that makes this worth recording at all. "Fourteen
 * measurements withdrawn as wrong quantity" is a finding about
 * `src/lib/price/unit.ts`. Fourteen sentences are not.
 *
 * Same discipline as `review_items.reason_rule` and
 * `run_product_rejections.reason_rule`.
 */
export const DISREGARD_REASONS = [
  "wrong-product",
  "wrong-quantity",
  "implausible-price",
  "other",
] as const;

export type DisregardReason = (typeof DISREGARD_REASONS)[number];

/**
 * Stands in place of a reason where the offer as a whole does not count: by a
 * rule, by the assistant's reading, or because the user excluded it.
 *
 * Nobody judged this one measurement. The mark follows from what is known
 * about the offer and is set and lifted by `src/lib/pipeline/settle.ts` alone,
 * so a rule that is taken back brings the price history back as well.
 */
export const RULED_OUT = "ruled-out";

/**
 * Everything that was found for a product, as it looked the last time, and what
 * became of it.
 *
 * The current picture, where `price_points` is the history. It is kept for
 * offers that do not fit as well: that is how a changed rule can be applied
 * without searching again, and how a user sees what was sorted out and why.
 */
export const offers = sqliteTable(
  "offers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /** From `listingKey`: the merchant and the listing. */
    key: text("key").notNull(),
    /** The offer itself. Never read without `rawOfferSchema`. */
    offerJson: text("offer_json").notNull(),
    firstSeen: integer("first_seen", { mode: "timestamp" }).notNull(),
    lastSeen: integer("last_seen", { mode: "timestamp" }).notNull(),
    /** False once a search that was answered no longer brought it. */
    isCurrent: integer("is_current", { mode: "boolean" })
      .notNull()
      .default(true),
    /** What the assistant read out of it. Null while nobody has read it. */
    readingJson: text("reading_json"),
    /**
     * What it was read for. A reading made for another title or another version
     * of the specification does not count.
     */
    readFor: text("read_for"),
    /** Which model it is of, where that could be told. */
    modelKey: text("model_key"),
    /** From `decideOffer`, always in step with the specification. */
    verdict: text("verdict", {
      enum: ["match", "listed", "question", "rejected", "excluded"],
    }).notNull(),
    /** Which rule decided. Null where nothing is held against the offer. */
    rule: text("rule"),
    /** The same in German, as it stands beside the offer. */
    reason: text("reason"),
    /** How many pieces the price covers. Null unless it is comparable. */
    bundleCount: integer("bundle_count"),
    /**
     * A run found it or saw its price fall to the target, and the user has not
     * been told yet. Only kept for a product that reports every new offer.
     */
    untold: integer("untold", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    uniqueIndex("offers_product_key_unique").on(table.productId, table.key),
  ],
);

/**
 * What is remembered about a model beyond the offers that name it. There is a
 * row only where there is something to remember.
 */
export const models = sqliteTable(
  "models",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /** As in `offers.model_key`. */
    key: text("key").notNull(),
    name: text("name").notNull(),
    /** The user does not want it, whoever sells it. */
    excluded: integer("excluded", { mode: "boolean" }).notNull().default(false),
    /** Shops, stars, opinions and tests, fetched on request. */
    detailsJson: text("details_json"),
    fetchedAt: integer("fetched_at", { mode: "timestamp" }),
  },
  (table) => [
    uniqueIndex("models_product_key_unique").on(table.productId, table.key),
  ],
);

/**
 * What the user has said about an offer. One row per product and offer.
 *
 * Only the user writes here. What the rules make of an offer stands in
 * `offers` and is worked out again whenever something changes.
 */
export const matches = sqliteTable(
  "matches",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    source: text("source"),
    /**
     * What the offer is recognised by, from `answerKey`. Its address in most
     * cases, which is what the column is named after, but not in all.
     */
    offerKey: text("url").notNull(),
    /** When it was said. */
    lastSeen: integer("last_seen", { mode: "timestamp" }).notNull(),
    decision: text("decision", { enum: ["accepted", "rejected"] }).notNull(),
    /**
     * How many items this offer's price covers — but only when a *user* said
     * so while answering a review. Null means "resolve it the usual way", and
     * must never be read as a count.
     */
    bundleCount: integer("bundle_count"),
    /**
     * Which objections a yes has set aside, as `objectionKey` names them. Null
     * for an answer from before this was recorded.
     */
    settledJson: text("settled_json"),
  },
  (table) => [
    // Deduplication enforced by the database, not by convention.
    uniqueIndex("matches_product_url_unique").on(
      table.productId,
      table.offerKey,
    ),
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
     * The price point a confirmation wrote. Only in rows from before the
     * `offers` table: since then the price point follows from the answer.
     *
     * **No `onDelete` clause, and that is not an oversight.** SQLite cannot add
     * a foreign key with a clause via `ALTER TABLE`, so declaring one here
     * would describe a constraint the migration does not actually create — the
     * generated SQL silently drops it. Anything deleting a referenced price
     * point MUST clear this column first.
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
    /**
     * The price it was about, the best one of several. Null where there was
     * none: an advertisement on its own names no price.
     */
    pricePointId: integer("price_point_id").references(() => pricePoints.id, {
      onDelete: "cascade",
    }),
    sentAt: integer("sent_at", { mode: "timestamp" }).notNull(),
    channel: text("channel").notNull(),
    /**
     * - `target`      the price has reached the target
     * - `fall`        it is well below what it usually is
     * - `low`         it has never been this low
     * - `new-offers`  something new that fits
     */
    kind: text("kind", { enum: ALERT_KINDS }).notNull().default("target"),
    /** The text as it was sent. Null for messages from before it was kept. */
    message: text("message"),
    /** When it was to arrive, where the quiet hours held it back. */
    heldUntil: integer("held_until", { mode: "timestamp" }),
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
    /** Whether the schedule started it or somebody asked for it. */
    trigger: text("trigger", { enum: ["schedule", "manual"] })
      .notNull()
      .default("schedule"),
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
 * What one run did with one product.
 *
 * `run_failures` answers "which product fails every night". It cannot answer
 * "which product is searched and never matches anything", because that product
 * does not fail: its searches succeed, offers come back, and the filter turns
 * every one of them away. It writes nothing and throws nothing, so it appears
 * in no record while the run reports a clean result — and on screen it reads
 * exactly like a product created five minutes ago.
 *
 * A row exists only for a product a run actually **reached**. A product the
 * search budget never got to, or one created after the run, gets no row rather
 * than a row of zeros: zeros would state that it was searched and found
 * nothing, which is the one conclusion this table exists to make reliable.
 * Absence therefore means "not reached", "the run predates this table" or "the
 * product did not exist yet" — never "found nothing".
 */
export const runProductOutcomes = sqliteTable(
  "run_product_outcomes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    runId: integer("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    /**
     * A real foreign key with a cascade, and **no copied title** —
     * deliberately unlike `run_failures`.
     *
     * A failure is read on a screen about runs, where a product is often
     * deleted *because* it kept failing; hiding those entries would erase the
     * evidence for the decision, so the title is copied and the row survives.
     * An outcome row is read only in its own product's context — the detail
     * screen and the product list. Without the product it has no reader, and
     * keeping it would mean building one.
     */
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /** When this product's processing finished, not when the run started. */
    finishedAt: integer("finished_at", { mode: "timestamp" }).notNull(),
    searchesUsed: integer("searches_used").notNull(),
    offersSeen: integer("offers_seen").notNull(),
    /** Turned away by the deterministic filter. */
    offersRejected: integer("offers_rejected").notNull(),
    /**
     * Skipped because the user had already rejected them.
     *
     * Counted apart from `offersRejected` because the two mean opposite
     * things. A filter rejection may indicate a specification that matches
     * nothing; a user rejection is the system working exactly as designed. If
     * they were merged, a product where six offers were rejected by hand would
     * read like one that matches nothing, and the response it suggests —
     * loosen the specification — would be wrong.
     */
    offersDecided: integer("offers_decided").notNull(),
    duplicatesSkipped: integer("duplicates_skipped").notNull(),
    pricePointsWritten: integer("price_points_written").notNull(),
    reviewItemsCreated: integer("review_items_created").notNull(),
  },
  (table) => [
    index("run_product_outcomes_run_idx").on(table.runId),
    // "What has this product produced across runs?" without a scan.
    index("run_product_outcomes_product_idx").on(table.productId),
    // One outcome per product per run. The pipeline processes a product once.
    uniqueIndex("run_product_outcomes_unique").on(table.runId, table.productId),
  ],
);

/**
 * How often each rule rejected an offer, per product per run.
 *
 * "Nothing matched" says a product is unproductive. "Nine rejected on brand,
 * three on size" says what to change. Stored as columns rather than as prose
 * or a JSON blob for the same reason `review_items` stores `reason_rule`:
 * prose cannot be grouped or counted, and a blob is groupable only by parsing
 * — the defect shape this codebase already shipped once.
 */
export const runProductRejections = sqliteTable(
  "run_product_rejections",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    runId: integer("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /** The `RejectReason` variant: which rule turned the offer away. */
    reasonRule: text("reason_rule").notNull(),
    /**
     * The **specification's** side of the comparison only — the missing token,
     * the attribute key, the required condition. Never the offer's side: not
     * the observed price, not the merchant, not the offer title.
     *
     * That bound is the whole point. Keyed by the specification, the row count
     * is bounded by the product's own rules; keyed by the offer, every distinct
     * price is a new row and the table grows with the market. It would also
     * turn a tally into a partial archive of offers — a different decision,
     * made by accident.
     *
     * Empty string, never null, for a rule that has no discriminating detail.
     * SQLite treats every null as distinct in a unique index, so a nullable
     * column here would give an index that silently stops enforcing for
     * exactly the rows that need it least conspicuously — a guarantee that
     * half-works, which is worse than none.
     */
    reasonDetail: text("reason_detail").notNull(),
    count: integer("count").notNull(),
  },
  (table) => [
    index("run_product_rejections_run_idx").on(table.runId),
    index("run_product_rejections_product_idx").on(table.productId),
    uniqueIndex("run_product_rejections_unique").on(
      table.runId,
      table.productId,
      table.reasonRule,
      table.reasonDetail,
    ),
  ],
);

/**
 * Who holds the worker lock, for the message a second worker prints.
 *
 * It decides nothing: the lock is held by the operating system, see
 * `src/worker/ownership.ts`. A row can survive a hard crash, so it is no sign
 * that a worker is running either. The opaque token fences cleanup — an old
 * handle can never delete a successor's row.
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

/**
 * What the app asks the worker to do.
 *
 * Only the worker holds the keys to the search and to the notifications, so
 * the app cannot do either. It leaves a row here, and the worker picks it up
 * within seconds. No outcome means it is still waiting or being worked on.
 */
export const jobs = sqliteTable(
  "jobs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /**
     * - `search`        look for offers now
     * - `read`          have the assistant read what it has not read yet
     * - `look`          open the pages behind the questions about a product
     * - `details`       fetch shops, opinions and tests for one model
     * - `test-message`  send a notification
     */
    kind: text("kind", {
      enum: ["search", "read", "look", "details", "test-message"],
    }).notNull(),
    /** Null when it is about every product, or about none. */
    productId: integer("product_id").references(() => products.id, {
      onDelete: "cascade",
    }),
    /** The model a `details` request is about. */
    modelKey: text("model_key"),
    requestedAt: integer("requested_at", { mode: "timestamp" }).notNull(),
    startedAt: integer("started_at", { mode: "timestamp" }),
    finishedAt: integer("finished_at", { mode: "timestamp" }),
    /**
     * `expired` was never begun: it had been waiting while no worker ran.
     * `interrupted` was begun and cut short.
     */
    outcome: text("outcome", {
      enum: ["done", "failed", "expired", "interrupted"],
    }),
    /** What came of it, in German, as the user reads it. */
    message: text("message"),
    runId: integer("run_id").references(() => runs.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("jobs_outcome_idx").on(table.outcome),
    index("jobs_product_idx").on(table.productId),
  ],
);

/**
 * What the user set on the settings screen, one row per subject. Never a key
 * or a topic: those stay in the environment.
 *
 * Read through `src/db/settings.ts`, which knows the shape of each value.
 */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/**
 * The worker's sign of life, written by itself every minute.
 *
 * It is what the app knows about the worker. A row alone proves nothing:
 * whether one is running follows from how fresh `seenAt` is.
 */
export const workerStatus = sqliteTable(
  "worker_status",
  {
    singleton: integer("singleton").primaryKey().notNull(),
    startedAt: integer("started_at", { mode: "timestamp" }).notNull(),
    seenAt: integer("seen_at", { mode: "timestamp" }).notNull(),
    /** Set by an orderly end. Null after a crash, as while it runs. */
    stoppedAt: integer("stopped_at", { mode: "timestamp" }),
    nextRunAt: integer("next_run_at", { mode: "timestamp" }),
    /** What it is doing right now, or null while it waits. */
    activityJson: text("activity_json"),
    /** Why the planned searches bring nothing at the moment, or null. */
    problemJson: text("problem_json"),
  },
  (table) => [
    check("worker_status_singleton_check", sql`${table.singleton} = 1`),
  ],
);

/** What the search provider last said about the account. Numbers only. */
export const providerQuota = sqliteTable(
  "provider_quota",
  {
    singleton: integer("singleton").primaryKey().notNull(),
    searchesLeft: integer("searches_left").notNull(),
    searchesPerMonth: integer("searches_per_month").notNull(),
    /** A calendar day, `2027-01-09`. */
    renewsOn: text("renews_on"),
    checkedAt: integer("checked_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    check("provider_quota_singleton_check", sql`${table.singleton} = 1`),
  ],
);

/**
 * What was asked of a language model, and how much of it was used. The one
 * thing here that costs money, so it is counted as it happens.
 */
export const assistantUsage = sqliteTable(
  "assistant_usage",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    at: integer("at", { mode: "timestamp" }).notNull(),
    purpose: text("purpose", { enum: ["chat", "offers", "reports"] }).notNull(),
    /** The model as the provider names it: the price depends on it. */
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
  },
  (table) => [index("assistant_usage_at_idx").on(table.at)],
);

export type ProductRow = typeof products.$inferSelect;
export type ProductStatus = ProductRow["status"];
export type PricePointRow = typeof pricePoints.$inferSelect;
export type ReviewItemRow = typeof reviewItems.$inferSelect;
export type OfferRow = typeof offers.$inferSelect;
export type ModelRow = typeof models.$inferSelect;
export type RunRow = typeof runs.$inferSelect;
export type RunFailureRow = typeof runFailures.$inferSelect;
export type WorkerOwnershipRow = typeof workerOwnership.$inferSelect;
export type JobRow = typeof jobs.$inferSelect;
export type WorkerStatusRow = typeof workerStatus.$inferSelect;
export type ProviderQuotaRow = typeof providerQuota.$inferSelect;
