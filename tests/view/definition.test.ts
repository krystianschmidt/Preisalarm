import { describe, expect, it } from "vitest";

import {
  OPEN_FIELDS,
  STARTING_SUGGESTIONS,
  describeProposal,
} from "../../src/lib/view/definition";
import { validateSpec } from "../../src/lib/spec";

const minimal = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  searchQueries: ["Sony WH-1000XM5"],
});

describe("the panel beside the definition chat", () => {
  it("promises nothing a finished specification does not deliver", () => {
    // A field listed as coming and then absent would be a promise broken at
    // the moment the user is asked to agree. The barest specification is the
    // one that could break it.
    const delivered = describeProposal(minimal).map((entry) => entry.label);

    expect(OPEN_FIELDS.length).toBeGreaterThan(0);
    for (const label of OPEN_FIELDS) {
      expect(delivered, `${label} was promised`).toContain(label);
    }
  });

  it("shows the title, which on this screen stands nowhere else", () => {
    expect(describeProposal(minimal)[0]).toEqual({
      label: "Titel",
      value: "Sony WH-1000XM5",
    });
  });

  it("offers starting suggestions for the empty state", () => {
    expect(STARTING_SUGGESTIONS.length).toBeGreaterThan(0);
    for (const suggestion of STARTING_SUGGESTIONS) {
      expect(suggestion.trim()).not.toBe("");
    }
  });
});
