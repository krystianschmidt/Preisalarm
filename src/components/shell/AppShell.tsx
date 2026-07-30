import { getDb } from "@/db/index";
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
  // `getDb()` is outside the view function's own guard: opening the file can
  // fail before any query runs, and that must degrade the same way.
  let worker: WorkerStatusView;
  try {
    worker = loadWorkerStatus(getDb());
  } catch {
    worker = UNKNOWN_WORKER_STATUS;
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar worker={worker} />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
