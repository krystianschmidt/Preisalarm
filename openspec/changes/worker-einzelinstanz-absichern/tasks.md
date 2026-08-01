## 1. Persisted worker ownership

- [ ] 1.1 Add a singleton worker-ownership table to the Drizzle schema with a fixed key, PID, opaque owner token, and acquisition timestamp; keep credentials and environment values out of the row
- [ ] 1.2 Generate and review the additive SQLite migration, and extend migration/schema tests to prove existing databases gain the table without changing run history
- [ ] 1.3 Add focused database helpers that read, atomically create or conditionally replace ownership and delete only the row matching the caller's owner token

## 2. Safe acquisition and release

- [ ] 2.1 Implement an injectable PID-liveness probe that classifies only an explicit nonexistent process as dead and treats live, denied, malformed, or otherwise ambiguous results as still owned
- [ ] 2.2 Implement acquisition for an unowned database, refusal for a live/ambiguous owner, and token-conditional reclamation for a dead owner without any age threshold
- [ ] 2.3 Return an idempotent synchronous ownership handle whose release cannot delete a successor's claim
- [ ] 2.4 Test two connections contending for one temporary database, dead-owner takeover, fail-closed probe errors, PID reuse behaviour, release/re-acquisition, and obsolete-handle cleanup

## 3. Worker startup ordering

- [ ] 3.1 Introduce a testable startup coordinator that acquires ownership after fatal configuration checks and before `interruptStaleRuns`, returning a clear German refusal without invoking recovery on contention
- [ ] 3.2 Wire both scheduled and `--once` modes through the same ownership path; retain ownership between scheduled ticks and keep `createRunGuard()` as the in-process overlap guard
- [ ] 3.3 On contention, exit non-zero without opening or settling a run, registering cron, invoking the pipeline, or exposing the owner token or any environment value
- [ ] 3.4 Release ownership before `closeDb()` on normal one-shot completion, handled signals, and top-level failures after acquisition; keep hard-crash recovery dependent on the next PID check
- [ ] 3.5 Add orchestration and database assertions proving acquisition precedes stale-run recovery, a live owner's open run stays open, and a reclaimed dead owner's open run is interrupted before new work

## 4. Operational evidence and documentation

- [ ] 4.1 Update `docs/findings/worker-lauf-protokoll.md` and `docs/findings/worker-betrieb.md` with the new ownership boundary, fail-closed PID trade-off, and evidence gathered during implementation
- [ ] 4.2 Apply the migration to the development database and confirm existing run and failure records remain intact
- [ ] 4.3 Run `pnpm verify` and `openspec validate worker-einzelinstanz-absichern --strict`; no test or verification step may make a live provider request
- [ ] 4.4 Perform a two-process walk with the owner waiting on a far-future schedule: scheduled and one-shot contenders must both refuse, add or settle no run row, and spend no SerpApi quota; then stop the owner normally and confirm a fresh worker can acquire
- [ ] 4.5 Review the final diff, run the staged-file safety check for `.env`, `data/`, `.next/`, `node_modules/`, and `coverage/`, and record the implementation in one scoped commit
