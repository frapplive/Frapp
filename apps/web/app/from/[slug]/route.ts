import { NextResponse } from "next/server";
import { BROUGHT_BY_COOKIE, BROUGHT_BY_SECONDS } from "@repo/hooks/brought-by";
import { TENANT_SLUG_PATTERN } from "@repo/validation";
import { memberUrl } from "@/lib/release-ring.js";

/**
 * The link a chapter shares to bring another in (#8877): keeps which chapter
 * it was and goes on to starting one. The page that starts it reads the
 * cookie, so it isn't `HttpOnly`; it holds a chapter's address and nothing
 * else.
 *
 * Outside `proxy.ts`'s matcher: whoever opens it is most likely signed out,
 * and `/found` sends them to sign in itself.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const { origin, protocol } = memberUrl(request.url);
  const slug = (await params).slug.toLowerCase();
  const response = NextResponse.redirect(new URL("/found", origin));
  if (TENANT_SLUG_PATTERN.test(slug)) {
    response.cookies.set(BROUGHT_BY_COOKIE, slug, {
      path: "/",
      maxAge: BROUGHT_BY_SECONDS,
      sameSite: "lax",
      secure: protocol === "https:",
    });
  }
  return response;
}
