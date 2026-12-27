// Edge checks that run before every page and API route.
//
// 1. Cross-site request forgery: a state-changing API request that carries an
//    Origin header must come from this site. (Session cookies are SameSite=Lax
//    too; this is the second lock.) Stripe's webhook has no Origin and is
//    verified by its signature instead.
// 2. App pages need a session cookie; without one, go to sign-in and come back.
//    (Pages verify the session itself on the server — this only saves a round trip.)

import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "md_session";
const APP_PAGES = ["/chat", "/documents", "/question-sets", "/account", "/ask"];
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function requestHost(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    request.nextUrl.host
  )
    .split(",")[0]
    .trim()
    .toLowerCase();
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname.startsWith("/api/")) {
    if (MUTATING.has(request.method) && pathname !== "/api/billing/webhook") {
      const origin = request.headers.get("origin");
      if (origin && origin !== "null") {
        let originHost = "";
        try {
          originHost = new URL(origin).host.toLowerCase();
        } catch {
          /* malformed → rejected below */
        }
        if (originHost !== requestHost(request)) {
          return NextResponse.json(
            { error: { code: "forbidden", message: "Cross-site request blocked." } },
            { status: 403 },
          );
        }
      }
    }
    return NextResponse.next();
  }

  const isAppPage = APP_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (isAppPage && !request.cookies.get(SESSION_COOKIE)?.value) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|ico|jpg|webp)$).*)"],
};
