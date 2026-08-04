## Context

`createRunGuard()` prevents a second cron tick only inside one Node process. There is no coordination between two `pnpm worker` or `pnpm worker:once` processes sharing the SQLite file. Both can spend SerpApi quota and write pipeline results. More seriously, each startup currently calls `interruptStaleRuns()` on every open record under the assumption that no other work is in flight; a second process violates that assumption and can turn a live run into an immutable `interrupted` record.

The application is intentionally local and single-user, but accidental duplicate processes are realistic: a detached child already remained alive after its parent task was stopped. SQLite is the one resource both workers necessarily share and already serialises their writes.

## Goals / Non-Goals

**Goals:**

- Allow at most one live worker process to own a given SQLite database.
- Establish ownership before any stale-run recovery, one-shot run, or schedule registration.
- Refuse contention loudly and without changing run history or spending provider quota.
- Recover automatically after an owner process has actually disappeared.
- Release ownership without letting an old owner delete a newer owner's claim.
- Keep the coordination logic deterministic and testable without clocks or network calls.

**Non-Goals:**

- Coordinating workers across machines or network filesystems.
- Showing a live-worker indicator in the web UI; a stored owner row does not prove future liveness to a separate long-lived page.
- Replacing the in-process cron-tick guard or queueing skipped ticks.
- Changing shutdown semantics, pipeline isolation, search budgeting, or provider integrations.
- Inferring that a run or owner is dead merely because it is old.

## Decisions

### Store one fenced owner in the shared database

Add a singleton ownership table with a fixed key, the owner's operating-system PID, a random owner token, and an acquisition timestamp. Acquisition first attempts an atomic insert. On conflict it inspects the existing owner; stale replacement uses a conditional update against the observed token. SQLite's unique key and write serialisation decide simultaneous contenders, so exactly one receives an ownership handle.

Release deletes only the row carrying that handle's token. The token is fencing for cleanup: even if control flow is delayed, an old handle cannot remove a claim that has since been replaced. It is an opaque runtime identifier, not a credential, and never needs to be printed.

This protects the scarce-search-budget invariant: two processes cannot independently enter the only component allowed to spend SerpApi quota.

*Alternative rejected:* keep only `createRunGuard()`. Its boolean lives in one heap and cannot see a second process, which is the failure being addressed.

*Alternative rejected:* an exclusive filesystem marker. Crash recovery still needs owner identity, custom database paths need careful lock-path identity, and it creates a second persistence mechanism next to the database every worker already shares.

*Alternative rejected:* an extra locking dependency. The required operation is one singleton claim, which SQLite already supplies; adding a package would enlarge the installation and security surface without improving the local single-machine contract.

### Reclaim only an owner proven not to exist

Owner liveness is checked through an injected predicate whose production implementation probes the PID with signal `0`. Only an explicit “no such process” result makes the row reclaimable. A live process, an access-denied result, an unknown platform error, malformed ownership data, or PID reuse all fail closed and make the new worker refuse startup.

No timeout or heartbeat decides ownership. A laptop can sleep, a debugger can pause Node, and a provider call can stall; stealing ownership after an arbitrary duration would reintroduce the concurrent execution the lock exists to prevent. The acquisition timestamp is diagnostic only.

*Alternative rejected:* reclaim after a lease timeout. A time threshold can misclassify a paused but live process; the old process may resume inside an in-flight search after the new one has started.

*Alternative rejected:* never reclaim automatically. That is safe during contention but turns every crash or forced kill into a manual database repair, defeating unattended operation.

### Acquire after fatal configuration checks and before recovery

Startup may read configuration and verify that the database can open before claiming ownership. Once fatal configuration checks pass, it acquires ownership. A failed claim reports that another worker owns this database and exits non-zero; it must not call `interruptStaleRuns()`, open a run, register cron, or invoke the pipeline.

Only the owner performs interrupted-run recovery. If it replaced a dead owner, all still-open runs can then be attributed to a process that no longer exists and be settled before new work begins. This restores the premise behind the run-history rule without using a staleness threshold.

*Alternative rejected:* retain recovery before acquisition. That is the current race: a contender mutates the active owner's record before discovering that it must not work.

*Alternative rejected:* acquire before checking whether the database or schedule is usable. It would create avoidable claims during a startup that is already known to be fatal and complicate cleanup without protecting any work.

### Make ownership lifecycle explicit in the worker wiring

The acquisition API returns a handle with an idempotent synchronous release operation. One-shot completion releases before closing the shared database. Handled shutdown and top-level startup failure after acquisition do the same. A hard crash leaves the row behind by design; the next process reclaims it only after proving the PID is gone.

The scheduled worker keeps ownership for its whole process lifetime, while `createRunGuard()` continues to protect ticks within that owner. Ownership is not acquired and released per run: doing so would leave gaps between ticks in which a second scheduler could start and create two independently scheduled processes.

*Alternative rejected:* hold ownership only during `executeRun()`. That prevents simultaneous searches but still permits two schedulers to alternate, duplicate future work, and race startup recovery.

*Alternative rejected:* rely only on process `exit` cleanup. Hard termination does not run cleanup reliably, which is why stale-owner recovery is part of acquisition rather than an exceptional manual path.

### Test decisions below the cron wiring

Database tests use two connections to one temporary SQLite file and inject PID-liveness results. They cover simultaneous claims, live-owner refusal, dead-owner replacement, ambiguous-probe refusal, token-fenced cleanup, and re-acquisition after release. A small startup coordinator or injected collaborators verifies that ownership precedes `interruptStaleRuns()` and that refusal performs no recovery or run work.

Provider clients remain replaced by throwing test boundaries; no test starts a real cron schedule or sends a signal to an actual process.

*Alternative rejected:* prove coordination only by launching real workers. Process timing and platform signal behaviour would make the suite flaky, and a mistaken path could spend live quota. One manual two-process walk remains useful as operational evidence, not as the primary regression test.

## Risks / Trade-offs

- **PID reuse can make a dead owner look live** → Fail closed and name the blocking PID without exposing environment values. This can require deliberate operator cleanup, but it cannot create duplicate searches.
- **An unsupported or denied liveness probe can block startup** → Treat ambiguity as ownership, report the safe refusal, and test the classification separately. Silent takeover is the unsafe direction.
- **A schema migration is required before the worker starts** → Generate and apply the additive table migration before running either process; the web application does not depend on the table.
- **A hard crash leaves ownership behind** → The next acquisition checks the recorded PID and conditionally replaces only the observed token.
- **Closing the database before releasing would strand a live-looking owner** → Centralise cleanup and make the tested order release-then-close.
- **This establishes single-machine, not distributed, exclusion** → State that boundary in the finding; database files on network shares and workers on different hosts remain unsupported.

## Migration Plan

1. Add the ownership table to the Drizzle schema and generate an additive migration.
2. Implement ownership acquisition/release and tests against temporary databases.
3. Move startup recovery behind successful acquisition and cover refusal ordering.
4. Run the full verification suite and migrate the development database.
5. Start one waiting worker, then attempt a second scheduled and one-shot worker; both contenders must refuse without adding or settling run rows.
6. Stop the owner normally and confirm a new worker can acquire. Separately seed a dead PID row and confirm safe takeover and stale-run recovery.

Rollback removes the worker wiring first so older code does not depend on the table. The additive table may remain unused; dropping it is unnecessary and would only make rollback destructive.

## Open Questions

None. The deliberate safe failure for ambiguous PID ownership is part of the contract, not an unresolved policy choice.
