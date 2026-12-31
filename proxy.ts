import { NextResponse, type NextRequest } from "next/server";

import { isWrite, judgeAddress, parseAllowedOrigins } from "./src/lib/origins";

/**
 * Runs in front of every page: is this address ours, and does a write come
 * from our own pages?
 *
 * The configured names are read here and not in `next.config.ts`, although
 * Next has a setting for them (`serverActions.allowedOrigins`). The standalone
 * server the container runs carries its configuration from the day the image
 * was built, so a name set when starting it never got there: behind a reverse
 * proxy that keeps the public name to itself, nothing could be saved, with the
 * variable set exactly as documented.
 *
 * Next still compares the origin with the host after this. Where the name is
 * configured and the reverse proxy did not pass it on, Next is told it here,
 * in the header a reverse proxy would have used.
 */
export function proxy(request: NextRequest): NextResponse {
  const { headers, method } = request;
  const verdict = judgeAddress(
    {
      method,
      host: headers.get("host"),
      forwardedHost: headers.get("x-forwarded-host"),
      origin: headers.get("origin"),
    },
    parseAllowedOrigins(process.env["APP_ORIGINS"]),
  );

  switch (verdict.kind) {
    case "answer":
      return NextResponse.next();

    case "answer-as": {
      const told = new Headers(headers);
      told.set("x-forwarded-host", verdict.host);
      return NextResponse.next({ request: { headers: told } });
    }

    case "refuse":
      console.warn(verdict.reason);
      return new NextResponse(verdict.reason, {
        status: 403,
        headers: {
          // Next's client passes the text of a refused action on to the screen
          // only if the type is exactly this. A browser window needs the
          // encoding with it.
          "content-type": isWrite(method)
            ? "text/plain"
            : "text/plain; charset=utf-8",
        },
      });
  }
}

export const config = {
  // Everything but the build's own files, which say nothing about anybody.
  matcher: ["/((?!_next/static|_next/image|icon.svg).*)"],
};
