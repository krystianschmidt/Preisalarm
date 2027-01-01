import { describe, expect, it } from "vitest";

import {
  MATCHED_ATTRIBUTE_KEYS,
  canCheck,
  conditionOf,
  detectCondition,
  detectSeason,
  matchAttribute,
  namedOnPage,
} from "../../src/lib/match/attributes";
import { aPage } from "../helpers/finds";

/** An offer that says nothing beyond its title. */
function match(key: string, required: string, rawTitle: string) {
  return matchAttribute(key, required, { rawTitle, secondHand: false });
}

describe("matcher table", () => {
  it("covers the four keys that need a reading of their own", () => {
    expect([...MATCHED_ATTRIBUTE_KEYS].sort()).toEqual([
      "condition",
      "load_index",
      "season",
      "size",
    ]);
  });

  it("distinguishes a missing matcher from a silent title", () => {
    // null means "nobody wrote a matcher"; "not-stated" means "the title does
    // not say". Collapsing these is the defect this change removes.
    expect(match("farbe", "rot", "Irgendein Reifen")).toBeNull();
    expect(match("season", "winter", "Irgendein Reifen")).toBe("not-stated");
  });

  it("knows which requirement would have an effect", () => {
    expect(canCheck("size", "205/55 R16")).toBe(true);
    expect(canCheck("size", "sehr groß")).toBe(false);
    expect(canCheck("farbe", "rot")).toBe(false);
    expect(canCheck("breite", "60 cm")).toBe(true);
    expect(canCheck("breite", "schmal")).toBe(false);
  });
});

describe("a measure under any name", () => {
  it.each([
    ["speicher", "256 GB", "Norda Phone 256GB schwarz"],
    ["speicher", "1 TB", "Norda Book 1000 GB"],
    // Three fans, and not three times as much.
    ["speicher", "24 GB", "Norda Card 3X 24GB OC"],
    ["bildschirm", "55 Zoll", 'Norda TV 55" 4K'],
    ["bildschirm", "55 Zoll", "Norda TV 139 cm (55 Zoll)"],
    ["breite", "60 cm", "Norda Geschirrspüler 600 mm"],
    ["breite", "60 cm", "Norda Geschirrspüler 59,8 cm breit"],
    ["breite", "60 cm", "Norda Kühlschrank 60 x 65 x 185 cm"],
    ["leistung", "2000 W", "Norda Wasserkocher 2 kW"],
  ])("%s %s is in „%s“", (key, required, title) => {
    expect(match(key, required, title)).toBe("satisfied");
  });

  it.each([
    ["speicher", "256 GB", "Norda Phone 128 GB schwarz"],
    ["bildschirm", "55 Zoll", "Norda TV 43 Zoll"],
    ["breite", "60 cm", "Norda Geschirrspüler 45 cm"],
  ])("%s %s is not in „%s“", (key, required, title) => {
    expect(match(key, required, title)).toBe("contradicted");
  });

  it("does not take one direction for another", () => {
    expect(match("breite", "60 cm", "Norda Kühlschrank 85 cm hoch")).toBe(
      "not-stated",
    );
    expect(match("höhe", "85 cm", "Norda Kühlschrank 85 cm hoch")).toBe(
      "satisfied",
    );
  });

  it("does not take one kind of amount for another", () => {
    expect(match("speicher", "256 GB", "Norda Phone 5000 mAh 120 Hz")).toBe(
      "not-stated",
    );
  });

  it("works under a key that means something else for a tyre", () => {
    expect(match("size", "55 Zoll", "Norda TV 43 Zoll")).toBe("contradicted");
  });
});

describe("size", () => {
  it("is satisfied by the same size with a space", () => {
    expect(match("size", "205/55 R16", "4x Continental 205/55 R16 91H")).toBe(
      "satisfied",
    );
  });

  it("is satisfied by the same size without a space", () => {
    expect(match("size", "205/55 R16", "4x Goodyear 205/55R16 91T")).toBe(
      "satisfied",
    );
  });

  it("is satisfied by a ZR notation", () => {
    expect(match("size", "225/45 R17", "Michelin 225/45 ZR17 94Y")).toBe(
      "satisfied",
    );
  });

  it.each([
    "205/55 R 16",
    "205/55R16C",
    "205/55-16",
    "205/55/16",
    "205-55-16",
    "205 55 R16",
    "205 55 16",
    "P205/55 R16",
  ])("is satisfied by „%s“", (written) => {
    expect(
      match("size", "205/55 R16", `Continental TS 870 ${written} 91H`),
    ).toBe("satisfied");
  });

  it.each(["195/65-15", "195 65 R15", "195 65 15"])(
    "is contradicted by „%s“",
    (written) => {
      expect(
        match("size", "205/55 R16", `Continental TS 870 ${written} 91T`),
      ).toBe("contradicted");
    },
  );

  it("does not make a size of other numbers", () => {
    for (const title of [
      "Continental TS 870 91H",
      "Reifentasche 60 x 25 cm, 4 Stück",
      "Felgenschloss 12 14 17",
      "Dunlop SP 215 9.95 R16",
      "Continental 205/55 91H",
    ]) {
      expect(match("size", "205/55 R16", title), title).toBe("not-stated");
    }
  });

  it("is contradicted by a different size", () => {
    expect(match("size", "205/55 R16", "4x Continental 205/60 R16 92H")).toBe(
      "contradicted",
    );
    expect(match("size", "205/55 R16", "4x Michelin 205/55 R17 91H")).toBe(
      "contradicted",
    );
  });

  it("does not read R160 as R16", () => {
    // The boundary check the corpus cannot assert: R160 must not satisfy R16.
    // The title states no other parseable size, so the verdict is not-stated
    // rather than contradicted — absence is not contradiction.
    expect(match("size", "205/55 R16", "4x Continental 205/55 R160 91H")).toBe(
      "not-stated",
    );
  });

  it("is satisfied when one of several sizes matches", () => {
    expect(
      match("size", "205/55 R16", "205/55 R16 und 225/45 R17 verfügbar"),
    ).toBe("satisfied");
  });

  it("says nothing when the title contains no size", () => {
    expect(match("size", "205/55 R16", "Continental WinterContact")).toBe(
      "not-stated",
    );
  });

  it("treats an unparseable requirement as unstated rather than rejecting all", () => {
    expect(match("size", "sehr groß", "4x Continental 205/55 R16")).toBe(
      "not-stated",
    );
  });
});

describe("season", () => {
  it("recognises the seasons it knows", () => {
    expect(detectSeason("4x Continental Winterreifen")).toBe("winter");
    expect(detectSeason("4x Continental Sommerreifen")).toBe("summer");
    expect(detectSeason("4x Goodyear Vector 4Seasons")).toBe("all");
    expect(detectSeason("4x Continental TS860")).toBeNull();
  });

  it("is satisfied by a synonym that never says winter", () => {
    for (const title of [
      "4x Continental TS860 M+S",
      "4x Continental TS860 M&S",
      "4x Michelin Alpin 6",
      "4x Goodyear UltraGrip 9+",
      "4x Bridgestone Blizzak LM005",
    ]) {
      expect(match("season", "winter", title), title).toBe("satisfied");
    }
  });

  it.each([
    ["Falken Eurowinter HS02", "winter"],
    ["Fulda Winterhawk 4", "winter"],
    ["ContiWinterContact TS 850 P", "winter"],
    ["Continental AllSeasonContact 2", "all"],
    ["Kleber Quadraxer 3 M+S", "all"],
    ["Hankook Kinergy 4 Seasons M+S", "all"],
    ["ContiPremiumContact 5", "summer"],
    ["ContiEcoContact 5", "summer"],
    ["Continental SportContact 7", "summer"],
  ])("reads „%s“ as %s", (title, season) => {
    expect(detectSeason(title)).toBe(season);
  });

  it("is contradicted by summer", () => {
    expect(match("season", "winter", "4x Continental PremiumContact 6")).toBe(
      "contradicted",
    );
  });

  it("is contradicted by all-season, which is a different season not an absent one", () => {
    expect(match("season", "winter", "4x Goodyear Vector 4Seasons")).toBe(
      "contradicted",
    );
    expect(match("season", "winter", "4x Vredestein Quatrac")).toBe(
      "contradicted",
    );
  });

  it("says nothing for an unrecognised line", () => {
    // The synonym list is necessarily incomplete. An unknown winter line must
    // be left unconfirmed, not rejected — a missed rejection is the right
    // direction for a vocabulary that cannot be finished.
    expect(match("season", "winter", "4x Nokian Hakkapeliitta R5")).toBe(
      "not-stated",
    );
  });

  it("does not read Ganzjahresreifen as winter or summer", () => {
    expect(detectSeason("4x Ganzjahresreifen 205/55 R16")).toBe("all");
  });
});

describe("condition", () => {
  it("shares one implementation with the top-level rule", () => {
    expect(detectCondition("4x Continental gebraucht")).toBe("used");
    expect(detectCondition("4x Continental Neuware")).toBe("new");
    expect(detectCondition("4x Continental TS860")).toBeNull();
  });

  it.each([
    "Sony WH-1000XM5 wie neu",
    "Sony WH-1000XM5 neuwertig",
    "Sony WH-1000XM5 B-Ware",
    "Sony WH-1000XM5 (Refurb)",
    "Sony WH-1000XM5 generalüberholt",
    "Sony WH-1000XM5 Kundenrückläufer",
    "Rancilio Silvia Vorführgerät",
    "Rancilio Silvia Ausstellungsstück neu verpackt",
    "4x Winterreifen runderneuert 205/55 R16",
  ])("does not take „%s“ for a new one", (title) => {
    expect(detectCondition(title)).toBe("used");
  });

  it.each([
    ["Jeans im Used-Look, neu", "new"],
    ["Ungebrauchte Kaffeemühle", null],
    ["Messerset neu", "new"],
    ["Neues Modell 2026", null],
  ])("reads „%s“ as %s", (title, condition) => {
    expect(detectCondition(title)).toBe(condition);
  });

  it.each([
    // Both from a real answer, where the provider marked neither as used. The
    // first was the cheapest offer of its search.
    [
      "1x 205/55R16 94H Winterreifen Continental TS 870 6-6,5mm Dot3521",
      "used",
    ],
    [
      "2 x 205/55R16 91H pneus hiver Continental TS830P MO 8,5-9mm 2025",
      "used",
    ],
    ["4x Michelin Alpin 6 205/55 R16 91H NEU Profil 8 mm", "new"],
    // The size alone does not make a tyre.
    ["Schneeketten 205/55 R16 9mm", null],
    ["Winterräder 205/55 R16 91H 5x112 57,1mm", null],
    ["Sony WH-1000XM5 Kopfhörer 3,5mm", null],
  ])("reads the tread depth in „%s“ as %s", (title, condition) => {
    expect(detectCondition(title)).toBe(condition);
  });

  it("is contradicted by the opposite condition", () => {
    expect(match("condition", "new", "4x Continental gebraucht 6mm")).toBe(
      "contradicted",
    );
  });

  it("accepts anything when the requirement is any", () => {
    expect(match("condition", "any", "4x Continental gebraucht")).toBe(
      "satisfied",
    );
  });

  it("says nothing when the title is silent", () => {
    expect(match("condition", "new", "4x Continental TS860 205/55 R16")).toBe(
      "not-stated",
    );
  });
});

describe("load index", () => {
  it("is satisfied by the same index", () => {
    expect(match("load_index", "91", "4x Continental 205/55 R16 91H")).toBe(
      "satisfied",
    );
  });

  it("is contradicted by a different index", () => {
    expect(match("load_index", "94", "4x Continental 205/55 R16 91H")).toBe(
      "contradicted",
    );
  });

  it("says nothing when no index is stated", () => {
    expect(match("load_index", "91", "4x Continental 205/55 R16")).toBe(
      "not-stated",
    );
  });

  it("does not mistake the size for one", () => {
    expect(match("load_index", "91", "Continental TS 870 205 55 R 16")).toBe(
      "not-stated",
    );
  });

  it("does not mistake an ordinary number for a load index", () => {
    // The speed symbol is required by the pattern, so TS860 and the year in a
    // model name cannot masquerade as one.
    expect(match("load_index", "86", "4x Continental TS860 205/55 R16")).toBe(
      "not-stated",
    );
  });
});

// ---------------------------------------------------------------------------
// What the page adds to a title
// ---------------------------------------------------------------------------

describe("an amount named the way cards and phones are named", () => {
  it.each([
    "Norda RTX 5070 Dual O12G",
    "Norda Kraft 12G OC",
    "Norda RTX5070-12GD",
    "Norda Kraft 12 GDDR7",
    "Norda Phone 8+12G",
  ])("is the storage that was asked for: „%s“", (title) => {
    expect(match("speicher", "12 GB", title)).toBe("satisfied");
  });

  it.each([
    // The network it is in, and nothing about its storage.
    "Norda Phone 5G schwarz",
    "Norda Kraft 8G OC",
    // A weight.
    "Norda Halterung 12 g",
  ])("settles nothing when it is another: „%s“", (title) => {
    expect(match("speicher", "12 GB", title)).toBe("not-stated");
  });

  it("gives way to an amount that is written out", () => {
    expect(match("speicher", "12 GB", "Norda 12G Karte 8 GB")).toBe(
      "contradicted",
    );
  });
});

describe("an attribute the title does not mention", () => {
  const SILENT = "Norda RTX 5070 Dual";
  const onPage = (...[page]: Parameters<typeof aPage>) =>
    matchAttribute("speicher", "12 GB", {
      rawTitle: SILENT,
      secondHand: false,
      page: aPage(page),
    });

  it("is settled by the shop's own title", () => {
    expect(onPage({ title: "Norda RTX5070 Dual 12 GB GDDR7" })).toBe(
      "satisfied",
    );
    expect(onPage({ title: "Norda RTX5070 Dual 8 GB" })).toBe("contradicted");
  });

  it("is settled by what the page calls by that name", () => {
    expect(onPage({ facts: { Videospeicher: "12 GB" } })).toBe("satisfied");
    expect(onPage({ facts: { Videospeicher: "8 GB" } })).toBe("contradicted");
  });

  it("is confirmed by other facts, but not denied by them", () => {
    // The computer a card is meant for may have any memory.
    expect(onPage({ facts: { Ausführung: "12 GB" } })).toBe("satisfied");
    expect(onPage({ facts: { Ausführung: "32 GB" } })).toBe("not-stated");
  });

  it("stays open where the page sells more than one", () => {
    expect(onPage({ facts: { Videospeicher: "8 GB, 12 GB" } })).toBe(
      "not-stated",
    );
    expect(
      onPage({
        facts: { Videospeicher: "12 GB" },
        others: ["Norda RTX 5070 Dual 8 GB"],
      }),
    ).toBe("not-stated");
  });

  it("is not looked for where the title speaks", () => {
    expect(
      matchAttribute("speicher", "12 GB", {
        rawTitle: `${SILENT} 12 GB`,
        secondHand: false,
        page: aPage({ facts: { Videospeicher: "8 GB" } }),
      }),
    ).toBe("satisfied");
  });

  it("is named as it stands there, for whoever has to decide", () => {
    const page = aPage({
      facts: { Videospeicher: "8 GB, 12 GB", Länge: "24" },
    });

    expect(namedOnPage("speicher", page)).toBe("8 GB, 12 GB");
    expect(namedOnPage("breite", page)).toBeNull();
    expect(namedOnPage("speicher", null)).toBeNull();
  });
});

describe("the condition of an offer with two titles", () => {
  const conditionWith = (rawTitle: string, title: string) =>
    conditionOf({ rawTitle, secondHand: false, page: aPage({ title }) });

  it("is used if either of them says so", () => {
    expect(conditionWith("Norda KS 60", "Norda KS 60 B-Ware")).toBe("used");
    expect(conditionWith("Norda KS 60 gebraucht", "Norda KS 60 neu")).toBe(
      "used",
    );
  });

  it("is what the one says where the other is silent", () => {
    expect(conditionWith("Norda KS 60", "Norda KS 60, Neuware")).toBe("new");
    expect(conditionWith("Norda KS 60", "Norda KS 60 weiß")).toBeNull();
  });
});
