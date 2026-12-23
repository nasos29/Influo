import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PRIVATE_PREFIXES = [
  "/login",
  "/dashboard",
  "/admin",
  "/help-desk",
  "/logout",
  "/messages",
  "/reset-password",
  "/brand/login",
  "/brand/dashboard",
];

function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** App Router flight / prefetch requests must not inherit document CDN caching. */
function isAppRouterFlightRequest(request: NextRequest): boolean {
  const headers = request.headers;
  return (
    headers.get("rsc") === "1" ||
    headers.get("next-router-prefetch") === "1" ||
    headers.has("next-router-state-tree") ||
    headers.has("next-router-segment-prefetch") ||
    request.nextUrl.searchParams.has("_rsc")
  );
}

function isForceDynamicCollaborationsPath(pathname: string): boolean {
  return pathname === "/collaborations" || pathname === "/en/collaborations";
}

/** Private / force-dynamic pages that must not get the public HTML Cache-Control. */
const NO_PUBLIC_CACHE_PATHS = new Set([
  "/showcase/add-post",
  "/showcase/opt-out",
  "/brand/favorites",
  "/brand/messages",
  "/brand/signup",
  "/chat-embed",
  "/notifications/preferences",
  "/reviews/open",
  "/reviews/decline",
]);

function isNoPublicCachePath(pathname: string): boolean {
  const path = pathname === "/en" || pathname.startsWith("/en/") ? pathname.slice(3) || "/" : pathname;
  return NO_PUBLIC_CACHE_PATHS.has(path);
}

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const host = (request.headers.get("host") || "").split(":")[0].toLowerCase();

  // Production *.vercel.app is a duplicate of www. Preview deploys stay up, noindex.
  // /api is excluded by the matcher, so /api/cron/* is never redirected.
  if (host.endsWith(".vercel.app") && !pathname.startsWith("/api/cron")) {
    const productionHost = host === "influo.vercel.app" || process.env.VERCEL_ENV === "production";
    const preview = process.env.VERCEL_ENV === "preview" || !productionHost;
    if (preview) {
      const previewResponse = NextResponse.next();
      previewResponse.headers.set("X-Robots-Tag", "noindex, nofollow");
      return previewResponse;
    }
    const dest = request.nextUrl.clone();
    dest.protocol = "https:";
    dest.hostname = "www.influo.gr";
    dest.port = "";
    return NextResponse.redirect(dest, 308);
  }

  const response = NextResponse.next();

  const q = (request.nextUrl.searchParams.get("q") || "").trim();
  if (
    request.method === "GET" &&
    q &&
    (pathname === "/directory" || pathname === "/en/directory")
  ) {
    response.headers.set("X-Robots-Tag", "noindex, follow");
  }

  // Public HTML caching is for document navigations only. Flight/RSC responses,
  // force-dynamic /collaborations pages, and private/force-dynamic account pages
  // must keep Next's no-store so Link clicks cannot reuse a cached payload
  // (or HTML cached under the same URL).
  if (
    request.method === "GET" &&
    !isPrivatePath(pathname) &&
    !request.nextUrl.search &&
    !isAppRouterFlightRequest(request) &&
    !isForceDynamicCollaborationsPath(pathname) &&
    !isNoPublicCachePath(pathname)
  ) {
    response.headers.set("Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400");
  }

  return response;
}

/**
 * Real app pages only — skip API, Next internals, and common static assets.
 */
export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|_next/data|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml|js|css|woff2?|mp4|webm|map)$).*)",
  ],
};
