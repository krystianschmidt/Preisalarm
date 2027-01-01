/**
 * Saying that the planned searches bring nothing any more.
 *
 * One message per cause, and none before it is likely to last. What stands in
 * the way is kept in the worker's status, so that neither a restart nor the
 * next night starts over.
 */
import type { DbExecutor } from "@/db/index";
import { readQuota } from "@/db/quota";
import type { RunRow } from "@/db/schema";
import { readSetting } from "@/db/settings";
import { readProblem, storeProblem } from "@/db/worker-status";
import { deliver } from "@/lib/notify/deliver";
import type { NtfyDeps } from "@/lib/notify/ntfy";
import type { RunSummary } from "@/lib/pipeline/run";
import { describeProblem, type ProblemKind } from "@/lib/problem";

/**
 * What a run says about the searches: what stands in their way, null where they
 * work, and undefined where it asked nothing.
 */
export function problemOf({
  obstacle,
  searchesUsed,
  searchesFailed,
}: Pick<RunSummary, "obstacle" | "searchesUsed" | "searchesFailed">):
  ProblemKind | null | undefined {
  if (obstacle !== null) return obstacle;
  if (searchesUsed > 0) return null;
  return searchesFailed > 0 ? "no-answer" : undefined;
}

export async function mindProblem(
  db: DbExecutor,
  summary: RunSummary,
  trigger: RunRow["trigger"],
  deps: NtfyDeps = {},
): Promise<void> {
  const kind = problemOf(summary);
  if (kind === undefined) return;
  if (kind === null) {
    storeProblem(db, null);
    return;
  }
  // Whoever asked for the search is looking at its answer.
  if (trigger === "manual") return;

  const known = readProblem(db);
  const isNew = known?.kind !== kind;
  const problem = isNew
    ? { kind, since: new Date().toISOString(), told: false }
    : known;
  storeProblem(db, problem);

  // A single run without an answer may have been the network for a minute.
  if (problem.told || (isNew && kind === "no-answer")) return;

  const now = new Date();
  const { title, text } = describeProblem(
    kind,
    readQuota(db)?.renewsOn ?? null,
    now,
  );
  const appAddress = readSetting(db, "appAddress");
  const { result } = await deliver(
    db,
    {
      title: `Preiswächter: ${title}`,
      message: text,
      tags: ["warning"],
      ...(appAddress === null ? {} : { click: appAddress }),
    },
    deps,
  );
  // Undelivered, it is still to be told, and the next run tries again.
  if (result.delivered) storeProblem(db, { ...problem, told: true });
  else throw new Error(result.reason);
}
