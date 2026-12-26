import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const key = String(body?.key || "").slice(0, 80);
    const brand = String(body?.brand || "").slice(0, 120);
    const reason = String(body?.reason || "").slice(0, 120);
    if (!key || !reason) return NextResponse.json({ ok: false }, { status: 400 });
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && service) {
      const admin = createClient(url, service);
      await admin.from("email_log").insert({
        recipient: "support@influo.gr",
        subject: `Συνεργασία δεν ολοκληρώθηκε: ${brand}`,
        status: "not_completed_report",
        metadata: { key, brand, reason },
      }).then(() => {}, () => {});
    }
    console.log("[not-completed]", { key, brand, reason });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
