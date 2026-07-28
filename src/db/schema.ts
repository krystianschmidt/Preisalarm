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
    /** The question to put to the user, in German. */
    question: text("question").notNull(),
    status: text("status", { enum: ["open", "resolved"] })
      .notNull()
      .default("open"),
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
  },
  (table) => [
    index("alerts_product_idx").on(table.productId),
    // Answers "did we already announce this price point?" without a scan.
    uniqueIndex("alerts_price_point_unique").on(table.pricePointId),
  ],
);

export type ProductRow = typeof products.$inferSelect;
export type NewProductRow = typeof products.$inferInsert;
export type PricePointRow = typeof pricePoints.$inferSelect;
export type NewPricePointRow = typeof pricePoints.$inferInsert;
export type MatchRow = typeof matches.$inferSelect;
export type ReviewItemRow = typeof reviewItems.$inferSelect;
export type AlertRow = typeof alerts.$inferSelect;
