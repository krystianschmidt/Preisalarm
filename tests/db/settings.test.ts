import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { settings } from "../../src/db/schema";
import { readSetting, writeSetting } from "../../src/db/settings";
import {
  readWorkerReport,
  writeWorkerReport,
} from "../../src/db/worker-status";
import { createTempDatabase, type TempDatabase } from "./helpers";

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => ctx.cleanup());

describe("a setting", () => {
  it("is not there until somebody sets it", () => {
    expect(readSetting(ctx.db, "schedule")).toBeNull();
  });

  it("is replaced, not added to", () => {
    writeSetting(ctx.db, "schedule", { times: ["06:00"] });
    writeSetting(ctx.db, "schedule", { times: ["18:00", "07:00"] });

    expect(readSetting(ctx.db, "schedule")).toEqual({
      times: ["07:00", "18:00"],
    });
    expect(ctx.db.select().from(settings).all()).toHaveLength(1);
  });

  it.each(["{", '{"times":["abends"]}', "null"])(
    "counts as not set when it reads %s",
    (valueJson) => {
      // The worker reads it every two seconds. It must not die of it.
      ctx.db
        .insert(settings)
        .values({ key: "schedule", valueJson, updatedAt: new Date() })
        .run();

      expect(readSetting(ctx.db, "schedule")).toBeNull();
    },
  );
});

describe("the worker's report", () => {
  const base = {
    startedAt: new Date(2027, 0, 5, 6, 0),
    seenAt: new Date(2027, 0, 5, 6, 1),
    stoppedAt: null,
    nextRunAt: null,
    activity: null,
  };

  it("is one row, however often it is written", () => {
    writeWorkerReport(ctx.db, base);
    const later = {
      ...base,
      activity: {
        kind: "search" as const,
        productId: 1,
        productTitle: "Gasgrill",
        position: 1,
        total: 2,
      },
    };
    writeWorkerReport(ctx.db, later);

    expect(readWorkerReport(ctx.db)).toEqual(later);
  });

  it("loses the activity of an earlier moment", () => {
    writeWorkerReport(ctx.db, { ...base, activity: { kind: "test-message" } });
    writeWorkerReport(ctx.db, base);

    expect(readWorkerReport(ctx.db)?.activity).toBeNull();
  });
});
