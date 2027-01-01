/** Which of several wanted variants a title is about. */
import { expect, it } from "vitest";

import { variantIn } from "../../src/lib/match/variant";
import { validateSpec } from "../../src/lib/spec";

const wanting = (mustIncludeAny: string[], type = "category") =>
  validateSpec({
    type,
    title: "Grafikkarte ab 12 GB",
    category: "Grafikkarte",
    searchQueries: ["Grafikkarte 12 GB"],
    matchRules: { mustIncludeAny },
  });

it("is the one in the title, and the longer one where both are", () => {
  const cards = wanting(["5060", "5060 Ti", "5070"]);
  expect(variantIn(cards, "MSI RTX 5060 Ventus 12 GB")).toBe("5060");
  expect(variantIn(cards, "MSI RTX 5060Ti Gaming 16 GB")).toBe("5060 Ti");
  expect(variantIn(cards, "MSI RTX 5090")).toBeNull();
});

it("has one name however it is spelled", () => {
  const spelled = wanting(["5060 Ti", "5060Ti oder 5060-Ti", "5070"]);
  expect(variantIn(spelled, "MSI RTX 5060Ti")).toBe("5060 Ti");

  const sizes = wanting(["60 cm", "600 mm", "90 cm oder 900 mm"]);
  expect(variantIn(sizes, "Norda Herd 600 mm")).toBe("60 cm");
  expect(variantIn(sizes, "Norda Herd 900 mm")).toBe("90 cm");
});

it("takes a number: a bare word mostly says the same in other words", () => {
  const fridges = wanting(["Kühlschrank", "Kühlkombi"]);
  expect(variantIn(fridges, "Norda Kühlkombi 180 cm")).toBeNull();
  // And a product that is one model has none.
  expect(variantIn(wanting(["5060"], "concrete"), "MSI RTX 5060")).toBeNull();
});
