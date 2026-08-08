/**
 * Liveness, and deliberately nothing more.
 *
 * It answers one question: is this process serving? It does **not** open the
 * database. A health check that read the database would turn a moment of lock
 * contention into a container restart — and a restart is the last thing a lock
 * problem needs. Whether the data layer works is answered by the screens that
 * use it and by the recorded runs.
 *
 * Nothing here is a statement about the worker. It is a different process, and
 * this one cannot see it.
 */
export const dynamic = "force-dynamic";

export function GET(): Response {
  return new Response("ok\n", {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
