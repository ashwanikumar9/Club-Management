import Link from "next/link";
import type { Route } from "next";
import { Glyph } from "@/components/Glyph";

/**
 * The line above every scoreboard, and the way between scoring a match and watching it.
 *
 * Both screens are one component. Until now a scorer who tapped "Public view" landed on the same
 * controls they had just left, so nobody running a match could see what the crowd was seeing.
 */
export function ScreenTop({
  sport,
  venue,
  base,
  allowed,
  viewing,
}: {
  sport: string;
  venue?: string;
  base: string;
  /** May this person score it? */
  allowed: boolean;
  viewing: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h1 className="min-w-0 truncate text-sm text-muted">
        {sport}
        {venue ? ` · ${venue}` : ""}
      </h1>
      {allowed && (
        <Link
          href={(viewing ? `${base}/score` : base) as Route}
          data-testid={viewing ? "to-scoring" : "to-public"}
          className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-side-a"
        >
          {viewing ? "Score this" : "Public view"}
          <Glyph name="chevron" className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}
