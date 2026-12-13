import { NextResponse } from "next/server";
import { envelope, pointsCsv } from "@/lib/export/export";
import { exportsEnabled, loadClosedMatchRows } from "@/lib/export/source";

/**
 * Point-by-point export (requirement B7).
 *
 * This is the part of the archive no other source of Indian grassroots data has, so it is the part
 * worth making easy to take away and check.
 */
export async function GET(request: Request) {
  if (!exportsEnabled()) {
    return NextResponse.json({ error: "No database is configured, so there is nothing to export." }, { status: 503 });
  }
  const url = new URL(request.url);
  const tournamentId = url.searchParams.get("tournament");

  try {
    const rows = await loadClosedMatchRows({ tournamentId });
    const points = rows.flatMap((r) => r.points);
    if (url.searchParams.get("format") === "csv") {
      return new NextResponse(pointsCsv(rows), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="points.csv"`,
        },
      });
    }
    return NextResponse.json(envelope(points, points.length));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Export failed." }, { status: 502 });
  }
}
