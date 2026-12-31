import { getDb } from "@/db/index";
import { countOpenReviews } from "@/lib/view/review";
import {
  loadWorkerStatus,
  UNKNOWN_WORKER_STATUS,
  type WorkerStatusView,
} from "@/lib/view/worker";

import { Sidebar } from "./Sidebar";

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
  try {
    // Inside, because opening the file can fail before any query runs.
    const db = getDb();
    worker = loadWorkerStatus(db);
    openReviews = countOpenReviews(db);
  } catch {
    // Whatever was not read keeps saying so.
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar worker={worker} openReviews={openReviews} />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
