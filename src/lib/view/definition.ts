/**
 * The specification panel beside the definition chat, and how a chat starts.
 *
 * **The mockup imagines progressive slot-filling** — fields appearing one by
 * one as the conversation advances. The two-tool design does not work that
 * way: the model either asks one question or delivers a *complete*
 * specification, so there is no half-filled intermediate to render.
 *
 * Rather than fake it, the panel lists the fields that will be filled and
 * marks them open until a specification exists. That keeps the promise the
 * mockup was making — "you see what you are agreeing to before you agree" —
 * without inventing a progression the conversation does not have.
 */
import type { ProductSpec } from "@/lib/spec";

import { describeSpec, type SpecEntry } from "./spec-entries";

/** What the panel promises before anything is settled. */
export const OPEN_FIELDS: readonly string[] = [
  "Titel",
  "Gesucht wird",
  "Produktart",
  "Menge",
  "Zustand",
  "Preisziel",
  "Suchanfragen",
];

/** Everything the user agrees to by creating the product. */
export function describeProposal(spec: ProductSpec): SpecEntry[] {
  return [{ label: "Titel", value: spec.title }, ...describeSpec(spec)];
}

/** Suggestions for the empty state, each for something else the app can do. */
export const STARTING_SUGGESTIONS: readonly string[] = [
  "Winterreifen 205/55 R16, Continental oder Michelin, 4 Stück, höchstens 480 € für den Satz",
  "Heißluftfritteuse für vier Personen, lieber gut bewertet als billig, bis 100 €",
  "Sony WH-1000XM5, neu bis 279 € oder gebraucht bis 180 €",
];

export const ONBOARDING_START_TOKEN = "winterreifen";

export interface DefinitionStart {
  initialDraft: string;
  /** Navigation prepares text. Only the existing submit action may send it. */
  submitsAutomatically: false;
}

/** Resolve one allowlisted route token; arbitrary query text is never echoed. */
export function resolveDefinitionStart(
  token: string | string[] | undefined,
): DefinitionStart {
  return {
    initialDraft:
      token === ONBOARDING_START_TOKEN ? (STARTING_SUGGESTIONS[0] ?? "") : "",
    submitsAutomatically: false,
  };
}
