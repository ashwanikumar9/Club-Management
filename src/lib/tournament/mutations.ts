import { MutationError, addScorer, createMatch, newId } from "../rally/mutations";
import { validateRules } from "../rally/rules";
import { SPORTS } from "../rally/sports";
import type { Match, MatchFormat, RallyRules, SportKey } from "../rally/types";
import { tieSystem } from "../tie/systems";
import { createTie } from "../tie/tie";
import type { Tie } from "../tie/types";
import {
  buildKnockout,
  groupStageComplete,
  isByeFixture,
  fixtureOutcome,
  isMain,
  qualifiers,
  resolveSides,
  roundName,
  roundRobin,
  seedOrder,
  snakeAssign,
  thirdPlaceFixture,
  tournamentFinished,
  type Data,
} from "./engine";
import { canManageTournament } from "./access";
import { fixtureDoc, fixtureLink } from "./links";
import { OFFICIAL_RANKING, RANKINGS, type RankingKey } from "./ranking";
import type { Entry, EntryPlayer, Fixture, PointsConfig, Structure, Tournament } from "./types";
import { createKabaddiMatch } from "../kabaddi/mutations";
import { KABADDI_RULES } from "../kabaddi/rules";
import type { KabaddiMatch, KabaddiRules } from "../kabaddi/types";
import { createKhoKhoMatch } from "../khokho/mutations";
import { KHO_KHO_RULES } from "../khokho/rules";
import type { KhoKhoMatch, KhoKhoRules } from "../khokho/types";
import { createFootballMatch } from "../football/mutations";
import { createCricketMatch } from "../cricket/mutations";
import { CRICKET_RULES, validateCricketRules } from "../cricket/rules";
import type { CricketMatch, CricketRules } from "../cricket/types";
import { FOOTBALL_RULES } from "../football/rules";
import type { FootballMatch, FootballRules } from "../football/types";
import { isRallySport, type AnySport } from "../sports";

const now = () => new Date().toISOString();
const GROUP_LETTERS = "ABCDEFGHIJKLMNOP";

export interface NewTournamentInput {
  name: string;
  sport: AnySport;
  /** Kabaddi rules, when the sport is kabaddi. */
  kabaddiRules?: KabaddiRules;
  /** Kho-kho rules, when the sport is kho-kho. */
  khoKhoRules?: KhoKhoRules;
  /** Football rules, when the sport is football. */
  footballRules?: FootballRules;
  /** Cricket rules, when the sport is cricket. */
  cricketRules?: CricketRules;
  format: MatchFormat;
  venue: string;
  startDate: string;
  organiser: string;
  rules: RallyRules;
  points: PointsConfig;
  /** Group table order; defaults to the sport's official ranking. */
  ranking?: RankingKey;
  /** 2 = every pair in a league / group meets twice. */
  legs?: 1 | 2;
  structure: Structure;
  thirdPlace?: boolean;
  courts?: string[];
  /** Town or city, for "near you". */
  city?: string;
  /** Matches per tie for badminton / table tennis team events. */
  tieMatchCount?: number;
  /** Official team system for the ties. */
  tieSystem?: string;
}

/** Whether fixtures are team ties (badminton / table tennis team events) rather than single matches. */
export { canManageTournament };

export function usesTies(t: Pick<Tournament, "sport" | "format">): boolean {
  // Kabaddi and kho-kho are already team sports played as one contest: a fixture there is a single
  // match, not a tie made of several singles and doubles.
  return t.format === "team" && t.sport !== "volleyball" && isRallySport(t.sport);
}

export function createTournament(input: NewTournamentInput): Tournament {
  if (!input.name.trim()) throw new MutationError("Give the tournament a name.");
  // A kabaddi or kho-kho tournament carries its rules in its own field. The rally `rules` field
  // still has to hold something, so the badminton default stands in unused rather than being
  // validated as if a kabaddi tournament had games and sets.
  const kabaddi = input.sport === "kabaddi";
  const khoKho = input.sport === "kho_kho";
  const football = input.sport === "football";
  const cricket = input.sport === "cricket";
  const rules = isRallySport(input.sport) ? input.rules : SPORTS.badminton.rules;
  if (isRallySport(input.sport)) {
    const invalid = validateRules(input.rules);
    if (invalid) throw new MutationError(invalid);
  }
  if (input.sport === "athletics") {
    throw new MutationError("Athletics has no fixtures between two sides. Make an athletics event, or add one to a sports meet.");
  }
  // Checked here rather than when the first match is made: a tournament that is accepted with rules
  // no match can be played under fails weeks later, when the draw is made and the entries are in.
  const problem = cricket && input.cricketRules ? validateCricketRules(input.cricketRules) : null;
  if (problem) throw new MutationError(problem);
  const ties = usesTies(input);
  const system = ties ? tieSystem(input.tieSystem) : undefined;
  if (ties && input.tieSystem && system?.sport !== input.sport) throw new MutationError("Unknown team system for this sport.");
  const tieMatchCount = system ? system.slots.length : (input.tieMatchCount ?? 5);
  if (ties && (!Number.isInteger(tieMatchCount) || tieMatchCount < 1 || tieMatchCount > 9 || tieMatchCount % 2 === 0)) {
    throw new MutationError("A tie has an odd number of matches between 1 and 9.");
  }
  return {
    id: newId(),
    name: input.name.trim(),
    sport: input.sport,
    format: input.format,
    venue: input.venue.trim(),
    startDate: input.startDate,
    organiser: input.organiser,
    scorers: [],
    courts: input.courts?.length ? input.courts : ["Court 1"],
    city: input.city?.trim() || undefined,
    rules: { ...rules },
    kabaddiRules: kabaddi ? { ...(input.kabaddiRules ?? KABADDI_RULES) } : undefined,
    khoKhoRules: khoKho ? { ...(input.khoKhoRules ?? KHO_KHO_RULES) } : undefined,
    footballRules: football ? { ...(input.footballRules ?? FOOTBALL_RULES) } : undefined,
    cricketRules: cricket ? { ...(input.cricketRules ?? CRICKET_RULES) } : undefined,
    points: { ...input.points },
    ranking: input.ranking ?? OFFICIAL_RANKING[input.sport],
    legs: input.legs === 2 ? 2 : 1,
    structure: input.structure,
    qualifiersPerGroup: 2,
    thirdPlace: input.thirdPlace ?? false,
    tieMatchCount: ties ? tieMatchCount : undefined,
    tieSystem: system?.key,
    entries: [],
    groups: input.structure === "groups_knockout" ? makeGroups(2) : [],
    fixtures: [],
    stages: [],
    phase: "setup",
    createdAt: now(),
    version: 0,
  };
}

function makeGroups(count: number) {
  return Array.from({ length: count }, (_, i) => ({ id: newId(), name: `Group ${GROUP_LETTERS[i]}`, entryIds: [] as string[] }));
}

function requireOrganiser(t: Tournament, by: string) {
  if (!canManageTournament(t, by)) throw new MutationError("Only the organiser can change the tournament.");
}

function requireSetup(t: Tournament) {
  if (t.phase !== "setup") throw new MutationError("Fixtures have been generated; entries and groups are locked.");
}

export function addEntry(t: Tournament, by: string, name: string, players: EntryPlayer[], teamId?: string): Tournament {
  requireOrganiser(t, by);
  requireSetup(t);
  const clean = players
    .map((p) => ({ name: p.name.trim(), jersey: p.jersey?.trim() || undefined, cardId: p.cardId || undefined }))
    .filter((p) => p.name);
  const entryName = name.trim() || clean.map((p) => p.name).join(" / ");
  if (!entryName) throw new MutationError("Enter a name.");
  if (t.entries.some((e) => e.name.toLowerCase() === entryName.toLowerCase())) {
    throw new MutationError(`${entryName} is already in the tournament.`);
  }
  if (t.format === "doubles" && clean.length !== 2) throw new MutationError("A doubles pair needs two players.");
  if (teamId && t.entries.some((e) => e.teamId === teamId)) throw new MutationError(`${entryName} is already in the tournament.`);
  return { ...t, entries: [...t.entries, { id: newId(), name: entryName, players: clean, ...(teamId ? { teamId } : {}) }] };
}

export function removeEntry(t: Tournament, by: string, entryId: string): Tournament {
  requireOrganiser(t, by);
  requireSetup(t);
  return {
    ...t,
    entries: t.entries.filter((e) => e.id !== entryId),
    groups: t.groups.map((g) => ({ ...g, entryIds: g.entryIds.filter((id) => id !== entryId) })),
  };
}

/** Sets or clears a seed. Seeds must be unique; giving a used seed moves the other entry off it. */
export function setSeed(t: Tournament, by: string, entryId: string, seed: number | null): Tournament {
  requireOrganiser(t, by);
  requireSetup(t);
  if (seed !== null && (!Number.isInteger(seed) || seed < 1 || seed > t.entries.length)) {
    throw new MutationError(`Seeds go from 1 to ${t.entries.length}.`);
  }
  const entries = t.entries.map((e) => {
    if (e.id === entryId) return { ...e, seed: seed ?? undefined };
    if (seed !== null && e.seed === seed) return { ...e, seed: undefined };
    return e;
  });
  return { ...t, entries };
}

export function setStructure(t: Tournament, by: string, structure: Structure): Tournament {
  requireOrganiser(t, by);
  requireSetup(t);
  return { ...t, structure, groups: structure === "groups_knockout" ? (t.groups.length ? t.groups : makeGroups(2)) : [] };
}

/** The rules a tournament's matches are made with: one field per sport, only its own ever read. */
export type TournamentRulesPatch = Partial<Pick<Tournament, "rules" | "kabaddiRules" | "khoKhoRules" | "footballRules" | "cricketRules">>;

/**
 * Changes the rules every match will be played under, until the first fixture exists.
 *
 * An event inside a sports meet starts with the sport's standard rules, and this is the only place its
 * organiser can say that this year's cricket is six overs. Once fixtures exist their matches carry
 * their own copy, so changing it here would leave one competition played under two sets of rules.
 */
export function setTournamentRules(t: Tournament, by: string, patch: TournamentRulesPatch): Tournament {
  requireOrganiser(t, by);
  requireSetup(t);
  if (t.sport === "cricket") {
    if (!patch.cricketRules) return t;
    const problem = validateCricketRules(patch.cricketRules);
    if (problem) throw new MutationError(problem);
    return { ...t, cricketRules: { ...patch.cricketRules } };
  }
  if (t.sport === "kabaddi") return patch.kabaddiRules ? { ...t, kabaddiRules: { ...patch.kabaddiRules } } : t;
  if (t.sport === "kho_kho") return patch.khoKhoRules ? { ...t, khoKhoRules: { ...patch.khoKhoRules } } : t;
  if (t.sport === "football") return patch.footballRules ? { ...t, footballRules: { ...patch.footballRules } } : t;
  if (!patch.rules) return t;
  const invalid = validateRules(patch.rules);
  if (invalid) throw new MutationError(invalid);
  return { ...t, rules: { ...patch.rules } };
}

export function setGroupCount(t: Tournament, by: string, count: number): Tournament {
  requireOrganiser(t, by);
  requireSetup(t);
  if (!Number.isInteger(count) || count < 1 || count > GROUP_LETTERS.length) throw new MutationError("Choose between 1 and 16 groups.");
  const groups = makeGroups(count).map((g, i) => (t.groups[i] ? { ...t.groups[i] } : g));
  // Entries from removed groups become unassigned.
  return { ...t, groups };
}

/** Changes how group tables are ordered (and the points for custom tables). Allowed at any time; tables are recalculated. */
export function setRanking(t: Tournament, by: string, ranking: RankingKey, points?: PointsConfig): Tournament {
  requireOrganiser(t, by);
  if (!RANKINGS[ranking]) throw new MutationError("Unknown ranking.");
  const next = points ?? t.points;
  if (!Number.isInteger(next.win) || !Number.isInteger(next.loss) || next.win <= next.loss) {
    throw new MutationError("Points for a win must be a whole number higher than points for a loss.");
  }
  if (t.phase === "knockout" || t.phase === "complete") {
    if (t.structure === "groups_knockout") throw new MutationError("The knockout has been seeded from the group tables; the ranking can't change now.");
  }
  return { ...t, ranking, points: { ...next } };
}

export function setQualifiers(t: Tournament, by: string, perGroup: number): Tournament {
  requireOrganiser(t, by);
  requireSetup(t);
  if (!Number.isInteger(perGroup) || perGroup < 1) throw new MutationError("At least one team must qualify from each group.");
  return { ...t, qualifiersPerGroup: perGroup };
}

/**
 * Turns the third-place match on or off. Before fixtures exist this is just a setting; once the knockout
 * exists the play-off is added, or removed if it hasn't been created as a match yet.
 */
export function setThirdPlace(t: Tournament, by: string, on: boolean): Tournament {
  requireOrganiser(t, by);
  if (t.structure === "league") throw new MutationError("A league has no knockout, so there's no third-place match.");
  const existing = t.fixtures.find((f) => f.third && isMain(f));
  if (on && !existing && t.fixtures.some((f) => f.stage === "knockout" && isMain(f))) {
    const fixture = thirdPlaceFixture(t.fixtures.filter(isMain), newId);
    if (!fixture) throw new MutationError("The bracket has no semi-finals, so there's no third-place match.");
    return { ...t, thirdPlace: true, fixtures: [...t.fixtures, fixture], phase: t.phase === "complete" ? "knockout" : t.phase };
  }
  if (!on && existing) {
    if (fixtureLink(existing)) throw new MutationError("The third-place match has already been set up and can't be removed.");
    return { ...t, thirdPlace: false, fixtures: t.fixtures.filter((f) => !f.third) };
  }
  return { ...t, thirdPlace: on };
}

export function assignToGroup(t: Tournament, by: string, entryId: string, groupId: string | null): Tournament {
  requireOrganiser(t, by);
  requireSetup(t);
  return {
    ...t,
    groups: t.groups.map((g) => {
      const without = g.entryIds.filter((id) => id !== entryId);
      return { ...g, entryIds: g.id === groupId ? [...without, entryId] : without };
    }),
  };
}

/** Puts every entry into a group by seed, in snake order, so top seeds are spread across groups. */
export function autoAssignGroups(t: Tournament, by: string): Tournament {
  requireOrganiser(t, by);
  requireSetup(t);
  if (t.groups.length === 0) throw new MutationError("Add groups first.");
  const split = snakeAssign(seedOrder(t.entries).map((e) => e.id), t.groups.length);
  return { ...t, groups: t.groups.map((g, i) => ({ ...g, entryIds: split[i] })) };
}

export function renameGroup(t: Tournament, by: string, groupId: string, name: string): Tournament {
  requireOrganiser(t, by);
  if (!name.trim()) throw new MutationError("Group name can't be empty.");
  return { ...t, groups: t.groups.map((g) => (g.id === groupId ? { ...g, name: name.trim() } : g)) };
}

/** Adds a scorer to the tournament and to every match not yet closed. */
export function addTournamentScorer(t: Tournament, data: Data, by: string, user: string) {
  requireOrganiser(t, by);
  if (user === t.organiser || t.scorers.includes(user)) throw new MutationError(`${user} already has scoring access.`);
  const tieIds = new Set(t.fixtures.map((f) => f.tieId).filter(Boolean));
  const ties = Object.values(data.ties)
    .filter((x) => tieIds.has(x.id) && !x.scorers.includes(user))
    .map((x) => ({ ...x, scorers: [...x.scorers, user] }));
  const inTournament = (m: Match) => m.tournament?.id === t.id || (!!m.tie && tieIds.has(m.tie.id));
  const updatedMatches = Object.values(data.matches)
    .filter((m) => inTournament(m) && m.status !== "closed" && !m.scorers.some((s) => s.user === user))
    .map((m) => addScorer(m, by, user));
  // A tournament scorer must reach its kabaddi fixtures too, or they would be given access to a
  // tournament whose matches they cannot actually score.
  const kabaddi = Object.values(data.kabaddi ?? {})
    .filter((m) => m.tournament?.id === t.id && m.status !== "closed" && !m.scorers.some((s) => s.user === user))
    .map((m) => ({ ...m, scorers: [...m.scorers, { user, addedBy: by, addedAt: new Date().toISOString() }] }));
  const khokho = Object.values(data.khokho ?? {})
    .filter((m) => m.tournament?.id === t.id && m.status !== "closed" && !m.scorers.some((s) => s.user === user))
    .map((m) => ({ ...m, scorers: [...m.scorers, { user, addedBy: by, addedAt: new Date().toISOString() }] }));
  const football = Object.values(data.football ?? {})
    .filter((m) => m.tournament?.id === t.id && m.status !== "closed" && !m.scorers.some((s) => s.user === user))
    .map((m) => ({ ...m, scorers: [...m.scorers, { user, addedBy: by, addedAt: new Date().toISOString() }] }));
  // Cricket keeps its scorers as plain identities rather than as a record of who added whom, so
  // the same grant is a shorter line here.
  const cricket = Object.values(data.cricket ?? {})
    .filter((m) => m.tournament?.id === t.id && m.status !== "closed" && !m.scorers.includes(user))
    .map((m) => ({ ...m, scorers: [...m.scorers, user] }));
  return {
    tournament: { ...t, scorers: [...t.scorers, user] },
    matches: updatedMatches,
    ties,
    kabaddi,
    khokho,
    football,
    cricket,
  };
}

export function removeTournamentScorer(t: Tournament, by: string, user: string): Tournament {
  requireOrganiser(t, by);
  return { ...t, scorers: t.scorers.filter((s) => s !== user) };
}

function entryById(t: Tournament, id: string): Entry {
  const entry = t.entries.find((e) => e.id === id);
  if (!entry) throw new MutationError("Entry not found.");
  return entry;
}

export function fixtureLabel(t: Tournament, f: Fixture): string {
  if (f.stageId) {
    const stage = (t.stages ?? []).find((s) => s.id === f.stageId);
    const name = stage?.name ?? "Extra round";
    if (stage?.kind === "league") {
      const group = stage.groups.find((g) => g.id === f.groupId);
      return `${name}${stage.groups.length > 1 && group ? ` · ${group.name}` : ""} · Round ${f.round}`;
    }
    if (stage?.kind === "knockout") {
      if (f.third) return `${name} · Third place`;
      const inStage = t.fixtures.filter((x) => x.stageId === f.stageId && !x.third);
      const total = Math.max(...inStage.map((x) => x.round));
      const inRound = inStage.filter((x) => x.round === f.round).length;
      return `${name} · ${roundName(f.round, total)}${inRound > 1 ? ` ${f.index + 1}` : ""}`;
    }
    return `${name} · Match ${f.index + 1}`;
  }
  if (f.stage === "group") {
    const group = t.groups.find((g) => g.id === f.groupId);
    return t.structure === "league" ? `League · Round ${f.round}` : `${group?.name ?? "Group"} · Round ${f.round}`;
  }
  if (f.third) return "Third place";
  const main = t.fixtures.filter((x) => x.stage === "knockout" && isMain(x));
  const rounds = Math.max(...main.map((x) => x.round));
  const name = roundName(f.round, rounds);
  const inRound = main.filter((x) => x.round === f.round && !x.third).length;
  return inRound > 1 ? `${name} · Match ${f.index + 1}` : name;
}

export function matchForFixture(t: Tournament, f: Fixture, a: string, b: string): Match {
  const ea = entryById(t, a);
  const eb = entryById(t, b);
  const label = fixtureLabel(t, f);
  const match = createMatch({
    sport: t.sport as SportKey,
    title: `${t.name} · ${label}`,
    venue: t.venue,
    livestreamUrl: "",
    format: t.format,
    rules: t.rules,
    sides: { A: { name: ea.name, players: ea.players }, B: { name: eb.name, players: eb.players } },
    organiser: t.organiser,
    scorers: t.scorers,
  });
  return {
    ...match,
    sides: { A: { ...match.sides.A, entryId: a }, B: { ...match.sides.B, entryId: b } },
    tournament: { id: t.id, fixtureId: f.id, label },
    schedule: f.schedule ? { ...f.schedule } : undefined,
  };
}

export function kabaddiForFixture(t: Tournament, f: Fixture, a: string, b: string): KabaddiMatch {
  const ea = entryById(t, a);
  const eb = entryById(t, b);
  const label = fixtureLabel(t, f);
  const match = createKabaddiMatch({
    title: `${t.name} · ${label}`,
    venue: t.venue,
    livestreamUrl: "",
    rules: t.kabaddiRules ?? KABADDI_RULES,
    sides: {
      A: { name: ea.name, players: ea.players.map((p) => ({ name: p.name, jersey: p.jersey, cardId: p.cardId })) },
      B: { name: eb.name, players: eb.players.map((p) => ({ name: p.name, jersey: p.jersey, cardId: p.cardId })) },
    },
    organiser: t.organiser,
    scorers: t.scorers,
  });
  return {
    ...match,
    entryIds: { A: a, B: b },
    tournament: { id: t.id, fixtureId: f.id, label },
    schedule: f.schedule ? { ...f.schedule } : undefined,
  };
}

export function tieForFixture(t: Tournament, f: Fixture, a: string, b: string): Tie {
  const ea = entryById(t, a);
  const eb = entryById(t, b);
  const label = fixtureLabel(t, f);
  const tie = createTie({
    sport: t.sport as Tie["sport"],
    title: `${t.name} · ${label} · ${ea.name} vs ${eb.name}`,
    venue: t.venue,
    rules: t.rules,
    teams: { A: { name: ea.name, players: ea.players, entryId: a }, B: { name: eb.name, players: eb.players, entryId: b } },
    matchCount: t.tieMatchCount ?? 5,
    system: t.tieSystem,
    lineupMode: "at_start",
    organiser: t.organiser,
    scorers: t.scorers,
  });
  return { ...tie, tournament: { id: t.id, fixtureId: f.id, label }, schedule: f.schedule ? { ...f.schedule } : undefined };
}

export function khoKhoForFixture(t: Tournament, f: Fixture, a: string, b: string): KhoKhoMatch {
  const ea = entryById(t, a);
  const eb = entryById(t, b);
  const label = fixtureLabel(t, f);
  const match = createKhoKhoMatch({
    title: `${t.name} · ${label}`,
    venue: t.venue,
    livestreamUrl: "",
    rules: t.khoKhoRules ?? KHO_KHO_RULES,
    sides: {
      A: { name: ea.name, players: ea.players.map((p) => ({ name: p.name, jersey: p.jersey, cardId: p.cardId })) },
      B: { name: eb.name, players: eb.players.map((p) => ({ name: p.name, jersey: p.jersey, cardId: p.cardId })) },
    },
    organiser: t.organiser,
    scorers: t.scorers,
  });
  return {
    ...match,
    tournament: { id: t.id, fixtureId: f.id, label },
    entryIds: { A: a, B: b },
    schedule: f.schedule,
  };
}

export function footballForFixture(t: Tournament, f: Fixture, a: string, b: string): FootballMatch {
  const ea = entryById(t, a);
  const eb = entryById(t, b);
  const label = fixtureLabel(t, f);
  const match = createFootballMatch({
    title: `${t.name} · ${label}`,
    venue: t.venue,
    livestreamUrl: "",
    rules: t.footballRules ?? FOOTBALL_RULES,
    sides: {
      A: { name: ea.name, players: ea.players.map((p) => ({ name: p.name, jersey: p.jersey, cardId: p.cardId })) },
      B: { name: eb.name, players: eb.players.map((p) => ({ name: p.name, jersey: p.jersey, cardId: p.cardId })) },
    },
    organiser: t.organiser,
    scorers: t.scorers,
  });
  return {
    ...match,
    tournament: { id: t.id, fixtureId: f.id, label },
    entryIds: { A: a, B: b },
    schedule: f.schedule,
  };
}

export interface Created {
  tournament: Tournament;
  created: Match[];
  ties: Tie[];
  /** Kabaddi matches created for this tournament's fixtures. */
  kabaddi?: KabaddiMatch[];
  /** Kho-kho matches created for this tournament's fixtures. */
  khokho?: KhoKhoMatch[];
  /** Football matches created for this tournament's fixtures. */
  football?: FootballMatch[];
  /** Cricket matches created for this tournament's fixtures. */
  cricket?: CricketMatch[];
}

export function cricketForFixture(t: Tournament, f: Fixture, a: string, b: string): CricketMatch {
  const ea = entryById(t, a);
  const eb = entryById(t, b);
  const label = fixtureLabel(t, f);
  const match = createCricketMatch({
    title: `${t.name} · ${label}`,
    venue: t.venue,
    livestreamUrl: "",
    rules: t.cricketRules ?? CRICKET_RULES,
    sides: {
      A: { name: ea.name, players: ea.players.map((p) => ({ name: p.name, jersey: p.jersey, cardId: p.cardId })) },
      B: { name: eb.name, players: eb.players.map((p) => ({ name: p.name, jersey: p.jersey, cardId: p.cardId })) },
    },
    organiser: t.organiser,
  });
  return {
    ...match,
    scorers: t.scorers,
    tournament: { id: t.id, fixtureId: f.id, label },
    entryIds: { A: a, B: b },
    schedule: f.schedule,
  };
}

/** Creates the match (or team tie) for each fixture whose two sides are now known. */
/** The documents a tournament change creates or alters, by collection. */
type DocBundle = Required<Pick<Created, "ties" | "kabaddi" | "khokho" | "football" | "cricket">> & { matches: Match[] };

const emptyBundle = (): DocBundle => ({ matches: [], ties: [], kabaddi: [], khokho: [], football: [], cricket: [] });

const copyData = (data: Data): Required<Omit<Data, "athletics">> => ({
  matches: { ...data.matches },
  ties: { ...data.ties },
  kabaddi: { ...(data.kabaddi ?? {}) },
  khokho: { ...(data.khokho ?? {}) },
  football: { ...(data.football ?? {}) },
  cricket: { ...(data.cricket ?? {}) },
});

/** Makes the match (or tie) for a fixture whose sides are known, and points the fixture at it. */
function playFixture(t: Tournament, f: Fixture, a: string, b: string, into: DocBundle) {
  if (t.sport === "kabaddi") {
    const match = kabaddiForFixture(t, f, a, b);
    f.kabaddiId = match.id;
    into.kabaddi.push(match);
  } else if (t.sport === "kho_kho") {
    const match = khoKhoForFixture(t, f, a, b);
    f.khoKhoId = match.id;
    into.khokho.push(match);
  } else if (t.sport === "football") {
    const match = footballForFixture(t, f, a, b);
    f.footballId = match.id;
    into.football.push(match);
  } else if (t.sport === "cricket") {
    const match = cricketForFixture(t, f, a, b);
    f.cricketId = match.id;
    into.cricket.push(match);
  } else if (usesTies(t)) {
    const tie = tieForFixture(t, f, a, b);
    f.tieId = tie.id;
    into.ties.push(tie);
  } else {
    const match = matchForFixture(t, f, a, b);
    f.matchId = match.id;
    into.matches.push(match);
  }
}

/**
 * Puts different entries into a fixture's match, which has not started.
 *
 * The match keeps its id, its schedule and its scorers; only who is playing changes.
 */
export function repairFixture(t: Tournament, f: Fixture, a: string, b: string, data: Data, into: DocBundle) {
  const found = fixtureDoc(f, data);
  if (!found) return;
  const { docs, id } = found.link;
  if (docs === "matches") into.matches.push({ ...data.matches[id], sides: matchForFixture(t, f, a, b).sides });
  else if (docs === "ties") {
    const fresh = tieForFixture(t, f, a, b);
    into.ties.push({ ...data.ties[id], title: fresh.title, teams: fresh.teams, slots: fresh.slots });
  } else if (docs === "kabaddi") {
    const fresh = kabaddiForFixture(t, f, a, b);
    into.kabaddi.push({ ...data.kabaddi![id], sides: fresh.sides, entryIds: fresh.entryIds });
  } else if (docs === "khokho") {
    const fresh = khoKhoForFixture(t, f, a, b);
    into.khokho.push({ ...data.khokho![id], sides: fresh.sides, entryIds: fresh.entryIds });
  } else if (docs === "football") {
    const fresh = footballForFixture(t, f, a, b);
    into.football.push({ ...data.football![id], sides: fresh.sides, entryIds: fresh.entryIds });
  } else {
    const fresh = cricketForFixture(t, f, a, b);
    into.cricket.push({ ...data.cricket![id], sides: fresh.sides, entryIds: fresh.entryIds });
  }
}

export const newBundle = emptyBundle;

/** `data` with these documents in it, for working out what the change makes possible next. */
function withDocs(data: Data, docs: DocBundle): Data {
  const all = copyData(data);
  for (const m of docs.matches) all.matches[m.id] = m;
  for (const m of docs.ties) all.ties[m.id] = m;
  for (const m of docs.kabaddi) all.kabaddi[m.id] = m;
  for (const m of docs.khokho) all.khokho[m.id] = m;
  for (const m of docs.football) all.football[m.id] = m;
  for (const m of docs.cricket) all.cricket[m.id] = m;
  return all;
}

export function createReady(t: Tournament, data: Data): Created {
  const made = emptyBundle();
  const fixtures = t.fixtures.map((f) => ({ ...f }));
  const withFixtures = { ...t, fixtures };
  for (const f of fixtures) {
    if (fixtureLink(f) || isByeFixture(f)) continue;
    // A match made in this pass has no result yet, so it can never decide another fixture here.
    const { a, b } = resolveSides(f, fixtures, data);
    if (a && b) playFixture(withFixtures, f, a, b, made);
  }
  const { matches, ...rest } = made;
  return { tournament: withFixtures, created: matches, ...rest };
}

/**
 * Locks the entries and opens the groups, without inventing a single fixture.
 *
 * The alternative — generating the whole round-robin the moment entries are in — produces a draw
 * nobody chose: every pairing at no time, on no court, with no referee, which the organiser then
 * edits one by one. At a real event the fixtures are decided as the draw is made, so this leaves
 * the list empty and lets them be added with their time, venue and officials already on them.
 *
 * Knockouts are the exception and still build their bracket: the rounds after the first are
 * "winner of QF1", which only a bracket can express.
 */
export function startFixtures(t: Tournament, by: string, data: Data): Created {
  requireOrganiser(t, by);
  requireSetup(t);
  if (t.entries.length < 2) throw new MutationError("Add at least two entries.");
  if (t.structure === "knockout") return generateFixtures(t, by, data);

  const groups =
    t.structure === "league" ? [{ id: newId(), name: "League", entryIds: t.entries.map((e) => e.id) }] : t.groups;
  if (t.structure === "groups_knockout") {
    const assigned = new Set(groups.flatMap((g) => g.entryIds));
    const missing = t.entries.filter((e) => !assigned.has(e.id));
    if (missing.length) throw new MutationError(`Put every entry in a group first (${missing.map((e) => e.name).join(", ")}).`);
    const small = groups.find((g) => g.entryIds.length < 2);
    if (small) throw new MutationError(`${small.name} needs at least two entries.`);
  }
  return createReady({ ...t, groups, fixtures: [], phase: "groups" }, data);
}

export function generateFixtures(t: Tournament, by: string, data: Data): Created {
  requireOrganiser(t, by);
  requireSetup(t);
  if (t.entries.length < 2) throw new MutationError("Add at least two entries.");

  let next: Tournament;
  if (t.structure === "knockout") {
    const ranked = seedOrder(t.entries).map((e) => e.id);
    next = { ...t, fixtures: buildKnockout(ranked, newId, t.thirdPlace), phase: "knockout" };
  } else {
    const groups = t.structure === "league" ? [{ id: newId(), name: "League", entryIds: t.entries.map((e) => e.id) }] : t.groups;
    if (t.structure === "groups_knockout") {
      const assigned = new Set(groups.flatMap((g) => g.entryIds));
      const missing = t.entries.filter((e) => !assigned.has(e.id));
      if (missing.length) throw new MutationError(`Put every entry in a group first (${missing.map((e) => e.name).join(", ")}).`);
      const small = groups.find((g) => g.entryIds.length < 2);
      if (small) throw new MutationError(`${small.name} needs at least two entries.`);
      const tooFew = groups.find((g) => g.entryIds.length < t.qualifiersPerGroup);
      if (tooFew) throw new MutationError(`${tooFew.name} has fewer entries than the number that qualify.`);
      if (groups.length * t.qualifiersPerGroup < 2) throw new MutationError("At least two entries must qualify for the knockout.");
    }
    const fixtures: Fixture[] = groups.flatMap((g) =>
      legRounds(g.entryIds, t.legs ?? 1).flatMap((pairs, r) =>
        pairs.map(([a, b], i) => ({
          id: newId(),
          stage: "group" as const,
          groupId: g.id,
          round: r + 1,
          index: i,
          a: { type: "entry" as const, entryId: a },
          b: { type: "entry" as const, entryId: b },
        })),
      ),
    );
    next = { ...t, groups, fixtures, phase: "groups" };
  }
  return createReady(next, data);
}

/** Round-robin rounds; with two legs the second half repeats every pairing with sides swapped. */
function legRounds(ids: string[], legs: number): [string, string][][] {
  const first = roundRobin(ids);
  if (legs < 2) return first;
  return [...first, ...first.map((pairs) => pairs.map(([a, b]) => [b, a] as [string, string]))];
}

/** Sets how many times each pair meets in the league / groups (before fixtures are generated). */
export function setLegs(t: Tournament, by: string, legs: 1 | 2): Tournament {
  requireOrganiser(t, by);
  requireSetup(t);
  if (t.structure === "knockout") throw new MutationError("A knockout has no league rounds.");
  return { ...t, legs };
}

/**
 * Ends a league that will not be played out, or opens it again.
 *
 * Rain, or a side going home. The table stands as it is, which only the organiser can decide.
 */
export function finishLeague(t: Tournament, by: string, data: Data, on: boolean): Tournament {
  requireOrganiser(t, by);
  if (t.structure !== "league" || t.phase === "setup") throw new MutationError("Only a league under way can be finished early.");
  if (on && !groupStageComplete(t, data)) throw new MutationError("Close the matches that have been added first.");
  return { ...t, finishedEarly: on || undefined, phase: on ? "complete" : "groups" };
}

/** Groups → knockout: once every group match has a result, seeds the qualifiers into the bracket. */
export function startKnockout(t: Tournament, by: string, data: Data): Created {
  requireOrganiser(t, by);
  if (t.structure !== "groups_knockout" || t.phase !== "groups") throw new MutationError("The knockout can't be started now.");
  if (!groupStageComplete(t, data)) throw new MutationError("Finish and close every group match first.");
  const ranked = qualifiers(t, data);
  const knockout = buildKnockout(ranked, newId, t.thirdPlace);
  return createReady({ ...t, fixtures: [...t.fixtures, ...knockout], phase: "knockout" }, data);
}

/**
 * Brings the tournament up to date with results: creates knockout matches / ties that became ready,
 * corrects the sides of ones not yet started if an earlier result was edited, and marks the tournament
 * complete. Returns the same tournament object and empty lists when nothing changed.
 */
export function syncTournament(t: Tournament, data: Data): Created & { updated: Match[]; updatedTies: Tie[] } {
  const none = { tournament: t, created: [], ties: [], kabaddi: [], khokho: [], football: [], cricket: [], updated: [], updatedTies: [] };
  if (t.phase === "setup") return none;
  const changed = emptyBundle();
  for (const f of t.fixtures) {
    if (f.stage !== "knockout" || !fixtureLink(f)) continue;
    const { a, b } = resolveSides(f, t.fixtures, data);
    if (!a || !b) continue;
    const current = fixtureOutcome(f, data);
    if (current.entries.A === a && current.entries.B === b) continue;
    // An earlier result was corrected. Only a match nobody has started is given its new sides; one
    // being played is left alone, because its score belongs to the people who are playing it.
    const startedTie = f.tieId ? data.ties[f.tieId]?.slots.some((s) => s.matchId) : false;
    if (current.status === "scheduled" && !startedTie) repairFixture(t, f, a, b, data, changed);
  }
  const merged = withDocs(data, changed);
  const ready = createReady(t, merged);
  const made: DocBundle = {
    matches: ready.created,
    ties: ready.ties,
    kabaddi: ready.kabaddi ?? [],
    khokho: ready.khokho ?? [],
    football: ready.football ?? [],
    cricket: ready.cricket ?? [],
  };
  const finished = tournamentFinished(ready.tournament, withDocs(merged, made));
  const playing =
    t.structure === "league" || (t.structure === "groups_knockout" && !t.fixtures.some((f) => f.stage === "knockout" && isMain(f)))
      ? "groups"
      : "knockout";
  const phase = finished ? "complete" : t.phase === "complete" ? playing : t.phase;
  const touched = [...Object.values(made), ...Object.values(changed)].some((list) => list.length > 0);
  if (!touched && phase === t.phase) return none;
  return {
    tournament: { ...ready.tournament, phase },
    created: made.matches,
    ties: made.ties,
    kabaddi: [...changed.kabaddi, ...made.kabaddi],
    khokho: [...changed.khokho, ...made.khokho],
    football: [...changed.football, ...made.football],
    cricket: [...changed.cricket, ...made.cricket],
    updated: changed.matches,
    updatedTies: changed.ties,
  };
}

export function sportFormats(sport: AnySport): MatchFormat[] {
  // Kabaddi is seven a side and kho-kho nine: team is the only format either has.
  if (!isRallySport(sport)) return ["team"];
  return SPORTS[sport].formats;
}
