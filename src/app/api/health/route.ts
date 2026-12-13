import { NextResponse } from "next/server";

/**
 * Health and keep-alive (requirement A9).
 *
 * Supabase free-tier projects pause after a stretch of inactivity, and a paused database on the
 * morning of an event is a total failure with no recovery time. A scheduled request to this route
 * touches the database often enough to keep the project awake.
 *
 * It also answers the question the pre-event check needs: is the database actually reachable from the
 * server right now? A 200 with `database: "ok"` is the only form of that answer worth trusting,
 * because it was obtained rather than assumed.
 *
 * Point an uptime pinger at it every few minutes. Note that a keep-alive is a mitigation, not a fix:
 * before a real event the project should be on a paid tier.
 */
// No `export const dynamic`: this Next.js build has cacheComponents enabled, which rejects that
// route segment config. The handler is dynamic anyway because it fetches with cache: "no-store".
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    return NextResponse.json({ status: "ok", mode: "prototype", database: "not configured" });
  }

  const startedAt = Date.now();
  try {
    // A HEAD against one row is the cheapest request that still proves the database answered, rather
    // than merely that the Supabase domain resolves.
    const response = await fetch(`${url}/rest/v1/documents?select=id&limit=1`, {
      method: "HEAD",
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: "no-store",
    });
    const ms = Date.now() - startedAt;
    if (!response.ok) {
      return NextResponse.json(
        { status: "degraded", mode: "remote", database: `http ${response.status}`, ms },
        { status: 503 },
      );
    }
    return NextResponse.json({ status: "ok", mode: "remote", database: "ok", ms });
  } catch (error) {
    return NextResponse.json(
      {
        status: "down",
        mode: "remote",
        database: error instanceof Error ? error.message : "unreachable",
        ms: Date.now() - startedAt,
      },
      { status: 503 },
    );
  }
}
