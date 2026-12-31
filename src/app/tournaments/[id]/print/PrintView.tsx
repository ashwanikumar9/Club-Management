"use client";

/**
 * The print page for one tournament.
 *
 * Its own route rather than a tab, so the printed page carries nothing but the sheet: no app
 * header, no navigation, no tab strip. A browser printing a tab prints the furniture around it.
 */
import Link from "next/link";
import { use } from "react";
import { PrintSheets } from "@/components/tournament/PrintSheets";
import {
  useFootballMatches,
  useKabaddiMatches,
  useKhoKhoMatches,
  useMatches,
  useTies,
  useTournament,
} from "@/lib/store";

export function PrintView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTournament(id);
  const matches = useMatches();
  const ties = useTies();
  const kabaddi = useKabaddiMatches();
  const khokho = useKhoKhoMatches();
  const football = useFootballMatches();

  if (t === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (t === null) {
    return (
      <div className="py-10 text-center">
        <p className="font-semibold">This tournament isn&rsquo;t here</p>
        <Link href="/" className="mt-3 inline-block text-sm font-medium text-side-a underline">
          Back to home
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="no-print">
        <Link href={`/tournaments/${id}`} className="text-sm font-medium text-side-a">
          ← Back to {t.name}
        </Link>
      </div>
      <PrintSheets
        t={t}
        data={{
          matches: matches ?? {},
          ties: ties ?? {},
          kabaddi: kabaddi ?? {},
          khokho: khokho ?? {},
          football: football ?? {},
        }}
      />
    </div>
  );
}
