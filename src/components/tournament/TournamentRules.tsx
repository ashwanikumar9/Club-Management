"use client";

import { useState } from "react";
import { CricketRulesEditor } from "@/components/cricket/RulesEditor";
import { FootballRulesEditor } from "@/components/football/RulesEditor";
import { KabaddiRulesEditor } from "@/components/kabaddi/RulesEditor";
import { KhoKhoRulesEditor } from "@/components/khokho/RulesEditor";
import { RulesFields } from "@/components/RulesFields";
import { CRICKET_RULES } from "@/lib/cricket/rules";
import { FOOTBALL_RULES } from "@/lib/football/rules";
import { KABADDI_RULES } from "@/lib/kabaddi/rules";
import { KHO_KHO_RULES } from "@/lib/khokho/rules";
import { SPORTS } from "@/lib/rally/sports";
import { isRallySport } from "@/lib/sports";
import { describeTournamentRules } from "@/lib/tournament/describe";
import { setTournamentRules, type TournamentRulesPatch } from "@/lib/tournament/mutations";
import type { Tournament } from "@/lib/tournament/types";

/**
 * The rules every match in this competition will be played under, changeable until the draw.
 *
 * An event added to a sports meet arrives with the sport's standard rules. Without this, a school
 * playing six-over cricket had to change the overs on every match, one scorer at a time.
 */
export function TournamentRules({
  t,
  user,
  edit,
}: {
  t: Tournament;
  user: string;
  edit: (m: (x: Tournament) => Tournament) => string | null;
}) {
  const [draft, setDraft] = useState<TournamentRulesPatch | null>(null);
  const sport = isRallySport(t.sport) ? SPORTS[t.sport] : undefined;

  const now: Required<TournamentRulesPatch> = {
    rules: t.rules,
    kabaddiRules: t.kabaddiRules ?? KABADDI_RULES,
    khoKhoRules: t.khoKhoRules ?? KHO_KHO_RULES,
    footballRules: t.footballRules ?? FOOTBALL_RULES,
    cricketRules: t.cricketRules ?? CRICKET_RULES,
    ...draft,
  };
  return (
    <section className="rounded-2xl border border-border bg-surface p-4" data-testid="tournament-rules">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Match rules</h2>
          <p className="mt-0.5 text-xs text-muted" data-testid="tournament-rules-line">
            {describeTournamentRules({ ...t, ...draft })}
          </p>
        </div>
        {!draft && (
          <button
            type="button"
            onClick={() => setDraft({})}
            data-testid="change-tournament-rules"
            className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-sm font-semibold"
          >
            Change
          </button>
        )}
      </div>

      {draft && (
        <div className="mt-3 space-y-3 border-t border-border pt-3">
          <p className="text-xs text-muted">Every match here is played under these. They are fixed once the first fixture is made.</p>
          {sport ? (
            <RulesFields rules={now.rules} setLabel={sport.setLabel} sport={sport.key} onChange={(rules) => setDraft({ rules })} />
          ) : t.sport === "cricket" ? (
            <CricketRulesEditor rules={now.cricketRules} onChange={(cricketRules) => setDraft({ cricketRules })} />
          ) : t.sport === "football" ? (
            <FootballRulesEditor rules={now.footballRules} onChange={(footballRules) => setDraft({ footballRules })} />
          ) : t.sport === "kho_kho" ? (
            <KhoKhoRulesEditor rules={now.khoKhoRules} onChange={(khoKhoRules) => setDraft({ khoKhoRules })} />
          ) : (
            <KabaddiRulesEditor rules={now.kabaddiRules} onChange={(kabaddiRules) => setDraft({ kabaddiRules })} />
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setDraft(null)} className="rounded-xl border border-border py-2.5 text-sm font-semibold">
              Cancel
            </button>
            <button
              type="button"
              data-testid="save-tournament-rules"
              onClick={() => {
                if (!edit((x) => setTournamentRules(x, user, draft))) setDraft(null);
              }}
              className="btn-grad rounded-xl py-2.5 text-sm font-semibold text-white"
            >
              Save rules
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
