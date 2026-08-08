import { NextResponse, type NextRequest } from "next/server";

import {
  describeOriginMismatch,
  isAllowedOrigin,
  parseAllowedOrigins,
} from "./src/lib/origins";

const ALLOWED_ORIGINS = parseAllowedOrigins(process.env["APP_ORIGINS"]);

/** Methods that can carry a server action. A read is never rejected for origin. */
const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Explains an origin mismatch; it does not enforce one.
 *
 * Lives in `proxy.ts`, not `middleware.ts`: Next 16 renamed the convention and
 * warns on the old name at build time.
 *
 * Next already performs the check and rejects the action. What it does not do
 * is say why in terms the operator of a deployment can act on — its message is
 * generic, and the symptom reaching the user is "saving does nothing". So this
 * writes the missing line and gets out of the way.
 *
 * Deliberately not a second gate. Two places deciding the same thing is two
 * places to keep in agreement, and the one that is not Next's would eventually
 * be the one that is wrong.
 */
export function proxy(request: NextRequest): NextResponse {
  if (
    ALLOWED_ORIGINS.length > 0 &&
    WRITE_METHODS.has(request.method) &&
    !isAllowedOrigin(
      request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
      ALLOWED_ORIGINS,
    )
  ) {
    console.warn(
      describeOriginMismatch(
        request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
        ALLOWED_ORIGINS,
      ),
    );
  }

  return NextResponse.next();
}

export const config = {
  // Everything except build output and static files: a server action can be
  // posted to any route, but none of those paths carry one.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
