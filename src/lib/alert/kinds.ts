/**
 * What a message can be about, and how often a product wants one.
 *
 * In a module of its own because the database, the worker and the screens all
 * name them, and the screens must not load anything that reaches the database.
 */

/** In the order in which one of them goes first: a run sends one message. */
export const ALERT_KINDS = ["target", "fall", "low", "new-offers"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const ALERT_MODES = ["once", "every-new"] as const;
export type AlertMode = (typeof ALERT_MODES)[number];

/** The falls that can be chosen, in percent below the usual price. */
export const FALLS = [10, 15, 20, 30] as const;
