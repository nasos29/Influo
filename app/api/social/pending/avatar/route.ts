import { NextResponse } from "next/server";
import {
  decryptPendingPayload,
  pendingCookieName,
  readCookieValue,
} from "@/lib/social/creatorPending";
import type { CreatorSocialPlatform } from "@/lib/social/creatorOAuth";
import {
  isAllowedPendingAvatarUrl,
  PENDING_AVATAR_MAX_BYTES,
} from "@/lib/social/pendingAvatarHosts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parsePlatform(raw: string | null): CreatorSocialPlatform | null {
  const p = String(raw || "")
    .trim()
    .toLowerCase();
  if (p === "instagram" || p === "tiktok" || p === "youtube") return p;
  return null;
}

/**
 * GET — download the pending platform avatar server-side (allowlisted CDN hosts only)
 * and return image bytes same-origin so the signup form can build a File.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const platform = parsePlatform(url.searchParams.get("platform"));
  if (!platform) {
    return NextResponse.json({ error: "invalid_platform" }, { status: 400 });
  }

  const raw = readCookieValue(request.headers.get("cookie"), pendingCookieName(platform));
  if (!raw) {
    return NextResponse.json({ error: "no_pending" }, { status: 404 });
  }
  const payload = decryptPendingPayload(raw);
  if (!payload || payload.platform !== platform) {
    return NextResponse.json({ error: "invalid_cookie" }, { status: 404 });
  }

  const avatarUrl = String(payload.prefill.avatarUrl || "").trim();
  if (!avatarUrl || !isAllowedPendingAvatarUrl(avatarUrl)) {
    return NextResponse.json({ error: "avatar_unavailable" }, { status: 404 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(avatarUrl, {
      redirect: "follow",
      headers: { Accept: "image/*,*/*;q=0.8" },
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    return NextResponse.json({ error: "fetch_failed" }, { status: 502 });
  }

  if (!upstream.ok) {
    return NextResponse.json({ error: "upstream_error" }, { status: 502 });
  }

  // Re-check final URL after redirects.
  if (!isAllowedPendingAvatarUrl(upstream.url || avatarUrl)) {
    return NextResponse.json({ error: "avatar_host_denied" }, { status: 403 });
  }

  const contentType = String(upstream.headers.get("content-type") || "")
    .split(";")[0]
    ?.trim()
    .toLowerCase();
  if (!contentType || !contentType.startsWith("image/")) {
    return NextResponse.json({ error: "not_image" }, { status: 415 });
  }

  const contentLength = Number(upstream.headers.get("content-length") || 0);
  if (contentLength > PENDING_AVATAR_MAX_BYTES) {
    return NextResponse.json({ error: "too_large" }, { status: 413 });
  }

  const buf = Buffer.from(await upstream.arrayBuffer());
  if (buf.byteLength === 0 || buf.byteLength > PENDING_AVATAR_MAX_BYTES) {
    return NextResponse.json({ error: "too_large" }, { status: 413 });
  }

  return new NextResponse(buf, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "private, no-store",
      "Content-Length": String(buf.byteLength),
    },
  });
}
