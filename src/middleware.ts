import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Account routes need a session. Optimistic: this only checks that a Better Auth session
 * cookie is present (no DB call here); route handlers and pages verify the session and event
 * ownership (or the operator role, /api/operator, or the vendor profile, /api/vendor) themselves. Guest tickets (/e/[slug]/i/[token]) and door helper links (/door/[token])
 * carry their own credential in the URL, so they don't come through here
 */
const SIGN_UP_FIRST = "/dashboard/vendor/new";

export async function middleware(request: NextRequest) {
  if (getSessionCookie(request) !== null) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // "Become a vendor" links reach people without an account; they sign up first (T-803)
  if (pathname === SIGN_UP_FIRST) {
    return NextResponse.redirect(new URL(`/signup?next=${SIGN_UP_FIRST}`, request.url));
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

// (/admin redirects to /dashboard in next.config.ts, before middleware runs)
export const config = {
  matcher: [
    "/dashboard/:path*",
    "/api/events/:path*",
    "/api/operator/:path*",
    // The vendor dashboard's API (Phase 8); the public /api/vendors stays outside
    "/api/vendor/:path*",
  ],
};
