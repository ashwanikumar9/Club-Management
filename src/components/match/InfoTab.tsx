"use client";

/**
 * The Info tab: the facts a match page opens on.
 *
 * Cricbuzz, ESPN and cricket.com.au all file the same set here — venue, date and time, toss,
 * officials, match number — because it is what someone checks first and what a result sheet has to
 * carry. The rows are identical across sports; only the words for the officials change.
 */
import Link from "next/link";
import { formatSchedule, noOfficials, type Officials } from "@/lib/officials";
import { TabSection } from "./MatchTabs";

export interface InfoRow {
  label: string;
  value: React.ReactNode;
}

function Rows({ rows, testid }: { rows: InfoRow[]; testid?: string }) {
  const shown = rows.filter((r) => r.value !== undefined && r.value !== null && r.value !== "");
  if (shown.length === 0) return null;
  return (
    <dl className="divide-y divide-border rounded-xl border border-border bg-surface" data-testid={testid}>
      {shown.map((r) => (
        <div key={r.label} className="flex gap-3 px-3 py-2.5 text-sm">
          <dt className="w-32 shrink-0 text-muted">{r.label}</dt>
          <dd className="min-w-0 flex-1 font-medium">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function InfoTab({
  sport,
  status,
  venue,
  schedule,
  officials,
  officialLabels,
  toss,
  format,
  extra,
  tournament,
  matchId,
}: {
  sport: string;
  status: "scheduled" | "live" | "closed";
  venue?: string;
  schedule?: { date?: string; time?: string; court?: string };
  officials?: Officials;
  /** What this sport calls its officials. Football has a referee; badminton an umpire. */
  officialLabels: { referee: string; assistants: string; tableOfficial: string };
  /** One sentence: who won the toss and what they chose. Null for a sport that has no toss. */
  toss?: string | null;
  /** The format in words — "2 × 45 min · 11 a side" — already written by the sport's own rules code. */
  format?: string;
  /** Anything only this sport has: the deciding-set toss, the raid clock, the number of turns. */
  extra?: InfoRow[];
  tournament?: { id: string; name: string };
  matchId: string;
}) {
  const when = formatSchedule(schedule);
  const statusWord = status === "live" ? "In progress" : status === "closed" ? "Finished" : "Not started";

  return (
    <div data-testid="info-tab">
      <TabSection title={toss === null ? "Event details" : "Match details"}>
        <Rows
          testid="info-details"
          rows={[
            { label: "Sport", value: sport },
            { label: "Status", value: statusWord },
            { label: "Match", value: officials?.matchNumber },
            {
              label: "Tournament",
              value: tournament ? (
                <Link href={`/tournaments/${tournament.id}`} className="text-side-a underline">
                  {tournament.name}
                </Link>
              ) : undefined,
            },
            { label: "Date & time", value: when || "Not set" },
            { label: "Venue", value: venue || "Not set" },
            { label: "Court / mat", value: schedule?.court },
            { label: "Format", value: format },
            ...(extra ?? []),
          ]}
        />
      </TabSection>

      {toss !== null && (
        <TabSection title="Toss">
          {toss ? (
            <p className="rounded-xl border border-border bg-surface p-3 text-sm" data-testid="info-toss">
              {toss}.
            </p>
          ) : (
            <p className="rounded-xl border border-border bg-surface p-3 text-sm text-muted" data-testid="info-toss">
              Not recorded.
            </p>
          )}
        </TabSection>
      )}

      <TabSection
        title="Officials"
        hint={noOfficials(officials) ? "A scorer can add these from the scoring screen, during or after the match." : undefined}
      >
        {noOfficials(officials) ? (
          <p className="rounded-xl border border-border bg-surface p-3 text-sm text-muted">Not recorded.</p>
        ) : (
          <Rows
            testid="info-officials"
            rows={[
              { label: officialLabels.referee, value: officials?.referee },
              { label: officialLabels.assistants, value: (officials?.assistants ?? []).join(", ") },
              { label: officialLabels.tableOfficial, value: officials?.tableOfficial },
            ]}
          />
        )}
      </TabSection>

      <p className="text-xs text-muted">
        Reference <span className="font-mono">{matchId}</span>
      </p>
    </div>
  );
}
