import { getDb } from "@/db/index";
import { countOpenReviews } from "@/lib/view/review";
import {
  loadWorkerStatus,
  UNKNOWN_WORKER_STATUS,
  type WorkerStatusView,
} from "@/lib/view/worker";
import { isAnythingRequested } from "@/db/jobs";
import { describeVersion } from "@/lib/version";

import { LiveRefresh } from "./LiveRefresh";
import { Navigation } from "./Navigation";

/**
 * Server component. The frame every screen renders inside.
 *
 * It reads the database, which is why the root layout declares
 * `dynamic = "force-dynamic"`: without it Next prerenders `/_not-found`, and
 * the read would run at build time against a file that need not exist there.
 *
 * `loadWorkerStatus` catches its own failures and returns an unknown state.
 * A layout that throws takes every screen with it, including the error pages.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  let worker: WorkerStatusView = UNKNOWN_WORKER_STATUS;
  let openReviews: number | null = null;
  let requested = false;
  try {
    // Inside, because opening the file can fail before any query runs.
    const db = getDb();
    worker = loadWorkerStatus(db);
    openReviews = countOpenReviews(db);
    requested = isAnythingRequested(db);
  } catch {
    // Whatever was not read keeps saying so.
  }

  // Without a worker nothing changes by itself, however long a request waits.
  const running = worker.kind === "busy" || worker.kind === "waiting";

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <LiveRefresh busy={worker.kind === "busy" || (running && requested)} />
      <Navigation
        worker={worker}
        openReviews={openReviews}
        version={describeVersion()}
      />
      {/* Room for the bar at the bottom of a phone. */}
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(var(--spacing-tabbar)+env(safe-area-inset-bottom))] md:pb-0">
        {children}
      </div>
    </div>
  );
}
