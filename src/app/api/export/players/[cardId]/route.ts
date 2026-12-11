import { NextResponse } from "next/server";
import { careerFromRows } from "@/lib/ledger/career";
import { careerJson, envelope } from "@/lib/export/export";
import { exportsEnabled, loadClosedMatchRows } from "@/lib/export/source";

/**
 * A player's career as JSON (requirements B4 and B7).
 *
 * The permanent, citable record for one card, built from projected rows rather than from anything
 * editable. `careerJson` picks fields explicitly, so nothing private can leak in by being added to
 * the internal type later.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ cardId: string }> }) {
  if (!exportsEnabled()) {
    return NextResponse.json({ error: "No database is configured, so there is nothing to export." }, { status: 503 });
  }
  const { cardId } = await params;
  try {
    const rows = await loadClosedMatchRows();
    const career = careerFromRows(rows, cardId);
    return NextResponse.json(envelope(careerJson(career), career.played));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Export failed." }, { status: 502 });
  }
}
