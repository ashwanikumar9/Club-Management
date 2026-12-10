/**
 * Competition levels, and who is allowed to claim one.
 *
 * A player card is only worth reading if its numbers mean something, and "played 40, won 28" means
 * nothing without knowing against whom. Cricket solved this long ago by never mixing formats in one
 * row: Tests, ODIs and first-class each get their own line. The same idea applies here, with level
 * in place of format.
 *
 * The rule that makes it trustworthy: a tournament may *claim* a level, but a claim only stands as
 * high as the organiser is verified to run. Anyone can type "State Championship" into a form. Until
 * a recognised body has verified that organiser, their results sit in the club row like everyone
 * else's. That is what keeps a verified state record from being worth the same as a Sunday league.
 */
export type EventLevel = "club" | "district" | "state" | "national" | "international";

/** Lowest to highest. Index doubles as the comparison value. */
export const LEVELS: EventLevel[] = ["club", "district", "state", "national", "international"];

export const LEVEL_LABEL: Record<EventLevel, string> = {
  club: "Club",
  district: "District",
  state: "State",
  national: "National",
  international: "International",
};

/** What the row means when a reader asks why a number is where it is. */
export const LEVEL_NOTE: Record<EventLevel, string> = {
  club: "Club and open events. Anyone can run these, so these results are self-reported.",
  district: "Run by an organiser verified by a district body.",
  state: "Run by an organiser verified by a state association.",
  national: "Run by an organiser verified by a national federation.",
  international: "Run under an international federation.",
};

export const rankOf = (level: EventLevel): number => LEVELS.indexOf(level);

/** A verification granted to an organiser by a body, up to a level. */
export interface OrganiserVerification {
  /** Identity key of the organiser, as matches and tournaments store it. */
  identity: string;
  level: EventLevel;
  /** The body that granted it, shown on the card so a reader can judge it for themselves. */
  body: string;
  verifiedAt: string;
  /** Set when a verification has been withdrawn; results keep the level they were played under. */
  revokedAt?: string;
}

/** What a tournament says about itself. Untrusted on its own. */
export interface LevelClaim {
  organiser: string;
  claimedLevel?: EventLevel;
}

const active = (v: OrganiserVerification, at?: string): boolean => {
  if (!v.revokedAt) return true;
  // A result keeps the level it was played under. Revoking a verification must not rewrite history,
  // or a federation withdrawing recognition would silently erase players' records.
  return !!at && at < v.revokedAt;
};

/** The highest level this organiser was verified for at a given moment. */
export function verifiedLevel(
  organiser: string,
  verifications: OrganiserVerification[],
  at?: string,
): EventLevel {
  return verifications
    .filter((v) => v.identity === organiser && active(v, at))
    .reduce<EventLevel>((best, v) => (rankOf(v.level) > rankOf(best) ? v.level : best), "club");
}

/**
 * The level a result actually counts at: the claim, capped by what the organiser may claim.
 *
 * No claim means club. A claim above the organiser's verification is not an error and is not
 * rejected — it simply does not raise the level. Rejecting it would push organisers towards not
 * describing their event at all.
 */
export function effectiveLevel(
  claim: LevelClaim | null | undefined,
  verifications: OrganiserVerification[],
  at?: string,
): EventLevel {
  if (!claim) return "club";
  const allowed = verifiedLevel(claim.organiser, verifications, at);
  const claimed = claim.claimedLevel ?? "club";
  return rankOf(claimed) <= rankOf(allowed) ? claimed : allowed;
}

/** Whether a level's results may be presented as verified rather than self-reported. */
export const isVerifiedLevel = (level: EventLevel): boolean => rankOf(level) > rankOf("club");

/** The body behind a level, for the "verified by" line on a card. */
export function verifyingBody(
  organiser: string,
  verifications: OrganiserVerification[],
  at?: string,
): string | null {
  const best = verifications
    .filter((v) => v.identity === organiser && active(v, at))
    .sort((a, b) => rankOf(b.level) - rankOf(a.level))[0];
  return best?.body ?? null;
}
