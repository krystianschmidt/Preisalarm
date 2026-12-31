"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent } from "react";

const WHILE_BUSY_MS = 2_500;

/**
 * Fetches the page again while the worker is doing something, so that whoever
 * asked for it sees it happen. Also when somebody returns to a tab: what it
 * shows may be from yesterday.
 */
export function LiveRefresh({ busy }: { busy: boolean }) {
  const router = useRouter();
  const refresh = useEffectEvent(() => router.refresh());

  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, WHILE_BUSY_MS);
    return () => clearInterval(timer);
  }, [busy]);

  useEffect(() => {
    function onReturn() {
      if (document.visibilityState === "visible") refresh();
    }
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, []);

  return null;
}
