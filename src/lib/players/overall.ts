/**
 * A player's record across every sport, for the header of their card.
 *
 * Worked out from the same projected rows as the table on the full profile, so the small card in a list
 * and the page it opens cannot show two different numbers.
 */
import { projectCricketMatch } from "../ledger/cricket-projection";
import { projectFootballMatch } from "../ledger/football-projection";
import { projectKabaddiMatch } from "../ledger/kabaddi-projection";
import { projectKhoKhoMatch } from "../ledger/khokho-projection";
import { projectMatch } from "../ledger/projection";
import { playerRecord } from "../ledger/record";
import { effectiveLevel } from "../integrity/levels";
import { ORGANISER_VERIFICATIONS } from "../integrity/verified";
import type { Data } from "../tournament/engine";

type Rows = ReturnType<typeof projectMatch>;

/** Every finished two-sided match as ledger rows. One that cannot be read is left out, not fatal. */
export function projectClosed(data: Data): Rows[] {
  const each = <T extends { status: string }>(items: Record<string, T> | undefined, project: (item: T) => Rows) =>
    Object.values(items ?? {})
      .filter((m) => m.status === "closed")
      .flatMap((m) => {
        try {
          return [project(m)];
        } catch {
          return [];
        }
      });
  return [
    ...each(data.matches, projectMatch),
    ...each(data.kabaddi, projectKabaddiMatch),
    ...each(data.khokho, projectKhoKhoMatch),
    ...each(data.football, projectFootballMatch),
    ...each(data.cricket, projectCricketMatch),
  ];
}

export function overallRecord(rows: Rows[], cardId: string): { played: number; won: number; form: ("W" | "L" | "D")[] } | undefined {
  const all = playerRecord(rows, cardId, () => effectiveLevel(null, ORGANISER_VERIFICATIONS, undefined)).byLevel.at(-1);
  return all ? { played: all.played, won: all.won, form: all.form } : undefined;
}
