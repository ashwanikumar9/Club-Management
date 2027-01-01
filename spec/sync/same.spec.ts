import { describe, expect, it } from "vitest";
import { mayWrite, sameDocument } from "@/lib/store";

describe("whether a save whose reply was lost had gone through", () => {
  const point = { id: "m1", version: 4, points: [{ id: "p1", side: "A" }], toss: undefined };

  it("sees past the order Postgres returns keys in, and fields JSON cannot carry", () => {
    expect(sameDocument({ version: 4, points: [{ side: "A", id: "p1" }], id: "m1" }, point)).toBe(true);
  });

  it("notices one more point, one fewer, and a different one", () => {
    expect(sameDocument({ ...point, points: [] }, point)).toBe(false);
    expect(sameDocument({ ...point, points: [...point.points, { id: "p2", side: "A" }] }, point)).toBe(false);
    expect(sameDocument({ ...point, points: [{ id: "p2", side: "A" }] }, point)).toBe(false);
  });

  it("does not confuse a list with an object, or nothing with something", () => {
    expect(sameDocument([], {})).toBe(false);
    expect(sameDocument(null, {})).toBe(false);
    expect(sameDocument(0, null)).toBe(false);
  });
});

describe("who may write to a tournament", () => {
  const t = { organiser: "+911", scorers: ["+912", { user: "+913" }] };

  it("is the organiser and its scorers, however they are stored", () => {
    expect(["+911", "+912", "+913"].map((u) => mayWrite(t, u))).toEqual([true, true, true]);
  });

  it("is not somebody given one match, nobody, or anyone when there is no tournament", () => {
    expect([mayWrite(t, "+914"), mayWrite(t, null), mayWrite(undefined, "+911")]).toEqual([false, false, false]);
  });
});
