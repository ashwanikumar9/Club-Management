import { NextResponse } from "next/server";
import { envelope, matchesCsv } from "@/lib/export/export";
import { exportsEnabled, loadClosedMatchRows } from "@/lib/export/source";

/**
 * Read-only match export (requirement B7).
 *
 * `?format=csv` for a spreadsheet, JSON otherwise. `?tournament=<id>` narrows it to one event.
 * Closed matches only, and no contact details in either format.
 */
export async function GET(request: Request) {
  if (!exportsEnabled()) {
    return NextResponse.json({ error: "No database is configured, so there is nothing to export." }, { status: 503 });
  }
  const url = new URL(request.url);
  const tournamentId = url.searchParams.get("tournament");
  const format = url.searchParams.get("format");

  try {
    const rows = await loadClosedMatchRows({ tournamentId });
    if (format === "csv") {
      return new NextResponse(matchesCsv(rows), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="matches.csv"`,
        },
      });
    }
    return NextResponse.json(envelope(rows.map((r) => ({ ...r.match, sides: r.sides })), rows.length));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Export failed." }, { status: 502 });
  }
}
