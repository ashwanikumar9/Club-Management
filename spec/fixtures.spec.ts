/**
 * Canary: proves the shared fixtures still build real matches through the real engine.
 * This is the one file in the specification suite that must pass today. If it fails, the fixtures have
 * drifted from `src/lib/rally` and every other spec file here is asserting against a fiction.
 */
import { describe, expect, it } from "vitest";
import { matchState } from "../src/lib/rally/engine";
import { closedMatch, liveMatch, score } from "./fixtures";

describe("spec fixtures", () => {
  it("builds a live match that is ready to score", () => {
    const match = liveMatch();
    expect(match.status).toBe("live");
    expect(match.toss?.firstServer).toBe("A");
  });

  it("builds a closed 21-0, 21-0 win for side A with 42 points in the log", () => {
    const match = closedMatch();
    const state = matchState(match);
    expect(match.status).toBe("closed");
    expect(state.winner).toBe("A");
    expect(state.setsWon).toEqual({ A: 2, B: 0 });
    expect(match.events).toHaveLength(42);
  });

  it("scores points for the side asked for", () => {
    const match = score(liveMatch(), "B", 5);
    expect(matchState(match).sets[0]).toMatchObject({ A: 0, B: 5 });
  });
});
