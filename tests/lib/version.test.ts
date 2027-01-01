import { describe, expect, it } from "vitest";

import { describeVersion } from "../../src/lib/version";

describe("describeVersion", () => {
  it.each([
    ["v0.1.0", "Version 0.1.0"],
    ["v0.1.0-1-g9b66f98", "Version 0.1.0 + 1 Änderung (9b66f98)"],
    ["v0.1.0-12-g9b66f98", "Version 0.1.0 + 12 Änderungen (9b66f98)"],
    ["v1.0.0-beta.2", "Version 1.0.0-beta.2"],
    [
      "v1.0.0-beta.2-3-g9b66f98",
      "Version 1.0.0-beta.2 + 3 Änderungen (9b66f98)",
    ],
    ["9b66f98", "Stand 9b66f98"],
  ])("reads %s", (built, shown) => {
    expect(describeVersion({ APP_VERSION: built })).toBe(shown);
  });

  it("claims no version where none was written into the build", () => {
    expect(describeVersion({})).toBe("Selbst gebaut");
    expect(describeVersion({ APP_VERSION: " " })).toBe("Selbst gebaut");
  });
});
