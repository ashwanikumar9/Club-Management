/**
 * Requirement A5: scorer onboarding through one link, and handing a match over.
 *
 * The thing being protected is the single-active-scorer rule. A link that both grants access and seizes
 * control would let a volunteer who opens it mid-game silently take the match off the person scoring it.
 *
 * Every sport is run through the same checks, because the sports added later had none of this: they told a
 * second scorer to "take over scoring to continue" and gave them no way to.
 */
import { describe, expect, it } from "vitest";
import { createAthleticsEvent } from "@/lib/athletics/mutations";
import { EVENT_PRESETS } from "@/lib/athletics/rules";
import { createCricketMatch } from "@/lib/cricket/mutations";
import { CRICKET_RULES } from "@/lib/cricket/rules";
import { createFootballMatch, recordGoal, setKickOff, startFootballMatch } from "@/lib/football/mutations";
import { FOOTBALL_RULES } from "@/lib/football/rules";
import { createKabaddiMatch, recordRaid, setFirstRaider, startKabaddiMatch } from "@/lib/kabaddi/mutations";
import { KABADDI_RULES } from "@/lib/kabaddi/rules";
import { createKhoKhoMatch, recordOut, setFirstChaser, startKhoKhoMatch } from "@/lib/khokho/mutations";
import { KHO_KHO_RULES } from "@/lib/khokho/rules";
import {
  addScorer,
  handOverScoring,
  hasScoringAccess,
  inviteCode,
  joinedByLink,
  removeScorer,
  requestTakeover,
  respondToTakeover,
  scorersOf,
  settleTakeover,
  TAKEOVER_SECONDS,
  type Scorable,
} from "@/lib/match/access";
import { addPoint } from "@/lib/rally/mutations";
import { liveMatch, ORGANISER, score } from "../fixtures";

const VOLUNTEER = "+919000000077";
const SECOND = "+919000000078";

const base = { title: "T", venue: "", livestreamUrl: "", organiser: ORGANISER, sides: { A: { name: "Patna", players: [] }, B: { name: "Ranchi", players: [] } } };
const made: [string, () => Scorable][] = [
  ["badminton", () => liveMatch()],
  ["kabaddi", () => startKabaddiMatch(setFirstRaider(createKabaddiMatch({ ...base, rules: KABADDI_RULES } as never), ORGANISER, "A"), ORGANISER)],
  ["kho-kho", () => startKhoKhoMatch(setFirstChaser(createKhoKhoMatch({ ...base, rules: KHO_KHO_RULES } as never), ORGANISER, "A"), ORGANISER)],
  ["football", () => startFootballMatch(setKickOff(createFootballMatch({ ...base, rules: FOOTBALL_RULES } as never), ORGANISER, "A"), ORGANISER)],
  ["cricket", () => createCricketMatch({ ...base, rules: CRICKET_RULES } as never)],
  ["athletics", () => createAthleticsEvent({ name: "100", venue: "", rules: EVENT_PRESETS[1].rules, athletes: [], organiser: ORGANISER })],
];
const turns = made.filter(([name]) => name !== "cricket" && name !== "athletics");

describe("the code in a link", () => {
  it("is long, readable aloud, and never the same twice", () => {
    const codes = new Set(Array.from({ length: 200 }, inviteCode));
    expect(codes.size).toBe(200);
    for (const c of codes) expect(c).toMatch(/^[a-km-np-z2-9]{16}$/);
  });

  it.each(made)("is not kept inside a %s match, which anybody can read", (_, make) => {
    expect(JSON.stringify(make())).not.toMatch(/scorerCode/);
  });
});

describe.each(made)("joining a %s match", (_, make) => {
  it("grants access and not control", () => {
    const m = make();
    const joined = joinedByLink(m, VOLUNTEER);
    expect(hasScoringAccess(joined, VOLUNTEER)).toBe(true);
    expect(joined.activeScorer).toBe(m.activeScorer);
  });

  it("changes nothing for somebody already in, or for the organiser", () => {
    const once = joinedByLink(make(), VOLUNTEER);
    expect(joinedByLink(once, VOLUNTEER)).toBe(once);
    expect(joinedByLink(once, ORGANISER)).toBe(once);
  });

  it("can be undone by the organiser, and only by the organiser", () => {
    const two = addScorer(joinedByLink(make(), VOLUNTEER), VOLUNTEER, SECOND);
    expect(scorersOf(two).map((s) => s.user)).toEqual(expect.arrayContaining([VOLUNTEER, SECOND]));
    expect(() => removeScorer(two, VOLUNTEER, SECOND)).toThrow(/organiser/);
    expect(hasScoringAccess(removeScorer(two, ORGANISER, VOLUNTEER), VOLUNTEER)).toBe(false);
  });

  it("is refused for a stranger adding a friend", () => {
    expect(() => addScorer(make(), SECOND, VOLUNTEER)).toThrow(/access/);
  });
});

describe.each(turns)("taking over a %s match", (_, make) => {
  const both = () => joinedByLink(joinedByLink(make(), VOLUNTEER), SECOND);

  it("is immediate for the organiser, whoever is scoring", () => {
    const theirs = handOverScoring(both(), ORGANISER, VOLUNTEER);
    expect(theirs.activeScorer).toBe(VOLUNTEER);
    expect(requestTakeover(theirs, ORGANISER).activeScorer).toBe(ORGANISER);
  });

  it("asks the person scoring, who may say no", () => {
    const asked = requestTakeover(both(), VOLUNTEER);
    expect(asked.activeScorer).toBe(ORGANISER);
    expect(respondToTakeover(asked, ORGANISER, false).activeScorer).toBe(ORGANISER);
    expect(respondToTakeover(asked, ORGANISER, true).activeScorer).toBe(VOLUNTEER);
  });

  it("goes through by itself when a dead phone does not answer", () => {
    const at = new Date();
    const asked = requestTakeover(both(), VOLUNTEER, at);
    expect(settleTakeover(asked, new Date(at.getTime() + 1000))).toBe(asked);
    expect(settleTakeover(asked, new Date(at.getTime() + TAKEOVER_SECONDS * 1000)).activeScorer).toBe(VOLUNTEER);
  });

  it("goes to nobody who has since been removed", () => {
    const at = new Date();
    const asked = removeScorer(requestTakeover(both(), VOLUNTEER, at), ORGANISER, VOLUNTEER);
    expect(settleTakeover(asked, new Date(at.getTime() + 60_000)).activeScorer).toBe(ORGANISER);
  });
});

describe("the person who took over", () => {
  const over = <T extends Scorable>(m: T) => requestTakeover(handOverScoring(joinedByLink(m, VOLUNTEER), ORGANISER, VOLUNTEER), VOLUNTEER);

  it("carries on from the same score, and the other one cannot", () => {
    const rally = over(score(liveMatch(), "A", 3));
    expect(addPoint(rally, "A", VOLUNTEER).match.activeScorer).toBe(VOLUNTEER);
    expect(() => addPoint(rally, "A", ORGANISER)).toThrow(/Take over/);

    const kabaddi = over(made[1][1]() as never) as never;
    expect(() => recordRaid(kabaddi, VOLUNTEER, { touches: 1 })).not.toThrow();
    expect(() => recordRaid(kabaddi, ORGANISER, { touches: 1 })).toThrow(/Take over/);
    const khokho = over(made[2][1]() as never) as never;
    expect(() => recordOut(khokho, VOLUNTEER)).not.toThrow();
    expect(() => recordOut(khokho, ORGANISER)).toThrow(/Take over/);
    const football = over(made[3][1]() as never) as never;
    expect(() => recordGoal(football, VOLUNTEER, { side: "A" })).not.toThrow();
    expect(() => recordGoal(football, ORGANISER, { side: "A" })).toThrow(/Take over/);
  });
});

describe("a closed match", () => {
  it("cannot be joined", () => {
    const m = { ...liveMatch(), status: "closed" as const };
    expect(() => joinedByLink(m, VOLUNTEER)).toThrow(/closed/);
  });
});
