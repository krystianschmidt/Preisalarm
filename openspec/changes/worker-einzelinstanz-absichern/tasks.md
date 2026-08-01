## 1. Persisted worker ownership

- [x] 1.1 Add a singleton worker-ownership table to the Drizzle schema with a fixed key, PID, opaque owner token, and acquisition timestamp; keep credentials and environment values out of the row
- [x] 1.2 Generate and review the additive SQLite migration, and extend migration/schema tests to prove existing databases gain the table without changing run history
- [x] 1.3 Add focused database helpers that read, atomically create or conditionally replace ownership and delete only the row matching the caller's owner token

## 2. Safe acquisition and release

- [x] 2.1 Implement an injectable PID-liveness probe that classifies only an explicit nonexistent process as dead and treats live, denied, malformed, or otherwise ambiguous results as still owned
- [x] 2.2 Implement acquisition for an unowned database, refusal for a live/ambiguous owner, and token-conditional reclamation for a dead owner without any age threshold
- [x] 2.3 Return an idempotent synchronous ownership handle whose release cannot delete a successor's claim
- [x] 2.4 Test two connections contending for one temporary database, dead-owner takeover, fail-closed probe errors, PID reuse behaviour, release/re-acquisition, and obsolete-handle cleanup

## 3. Worker startup ordering

- [x] 3.1 Introduce a testable startup coordinator that acquires ownership after fatal configuration checks and before `interruptStaleRuns`, returning a clear German refusal without invoking recovery on contention
- [x] 3.2 Wire both scheduled and `--once` modes through the same ownership path; retain ownership between scheduled ticks and keep `createRunGuard()` as the in-process overlap guard
- [x] 3.3 On contention, exit non-zero without opening or settling a run, registering cron, invoking the pipeline, or exposing the owner token or any environment value
- [x] 3.4 Release ownership before `closeDb()` on normal one-shot completion, handled signals, and top-level failures after acquisition; keep hard-crash recovery dependent on the next PID check
- [x] 3.5 Add orchestration and database assertions proving acquisition precedes stale-run recovery, a live owner's open run stays open, and a reclaimed dead owner's open run is interrupted before new work

## 4. Operational evidence and documentation

- [x] 4.1 Update `docs/findings/worker-lauf-protokoll.md` and `docs/findings/worker-betrieb.md` with the new ownership boundary, fail-closed PID trade-off, and evidence gathered during implementation
- [x] 4.2 Apply the migration to the development database and confirm existing run and failure records remain intact
- [x] 4.3 Run `pnpm verify` and `openspec validate worker-einzelinstanz-absichern --strict`; no test or verification step may make a live provider request
- [x] 4.4 Perform a two-process walk on an empty temporary database with the owner waiting on a far-future schedule: scheduled and one-shot contenders must both refuse, add or settle no run row, and spend no SerpApi quota; because Windows cannot deliver external Ctrl+C to the hidden worker, terminate it, prove stale-owner takeover with a fresh one-shot worker, and separately prove normal release with a second clean one-shot run
- [x] 4.5 Review the final diff, run the staged-file safety check for `.env`, `data/`, `.next/`, `node_modules/`, and `coverage/`, and record the implementation in one scoped commit
