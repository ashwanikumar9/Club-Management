import { CRICKET_RULES, describeCricketRules } from "../cricket/rules";
import { FOOTBALL_RULES, describeFootballRules } from "../football/rules";
import { KABADDI_RULES, describeKabaddiRules } from "../kabaddi/rules";
import { KHO_KHO_RULES, describeKhoKhoRules } from "../khokho/rules";
import { describeRules } from "../rally/rules";
import { SPORTS } from "../rally/sports";
import { isRallySport } from "../sports";
import type { Tournament } from "./types";

/**
 * The rules line for a tournament, whatever its sport.
 *
 * Each non-rally sport keeps its rules in its own field, so this branches on the sport. It used to fall
 * through to kabaddi for anything that was not a rally sport, and a kho-kho tournament's header
 * confidently described seven a side with a bonus line and a super tackle.
 */
export function describeTournamentRules(
  t: Pick<Tournament, "sport" | "rules" | "kabaddiRules" | "khoKhoRules" | "footballRules" | "cricketRules">,
): string {
  if (isRallySport(t.sport)) return describeRules(t.rules, SPORTS[t.sport].setLabel);
  if (t.sport === "kho_kho") return describeKhoKhoRules(t.khoKhoRules ?? KHO_KHO_RULES);
  if (t.sport === "football") return describeFootballRules(t.footballRules ?? FOOTBALL_RULES);
  if (t.sport === "cricket") return describeCricketRules(t.cricketRules ?? CRICKET_RULES);
  return describeKabaddiRules(t.kabaddiRules ?? KABADDI_RULES);
}
