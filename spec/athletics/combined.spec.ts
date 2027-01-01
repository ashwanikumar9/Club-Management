import { describe, expect, it } from "vitest";
import { COMBINED_EVENTS, combinedPoints, type CombinedKey } from "@/lib/athletics/combined";

/** Event by event: [mark as milliseconds or centimetres, points published for it]. */
const RECORDS: { who: string; event: CombinedKey; total: number; marks: [number, number][] }[] = [
  {
    who: "Kevin Mayer, decathlon world record, Talence 2018",
    event: "decathlon",
    total: 9126,
    marks: [[10550, 963], [780, 1010], [1600, 851], [205, 850], [48420, 889], [13750, 1007], [5054, 882], [545, 1051], [7190, 918], [276110, 705]],
  },
  {
    who: "Jackie Joyner-Kersee, heptathlon world record, Seoul 1988",
    event: "heptathlon",
    total: 7291,
    marks: [[12690, 1172], [186, 1054], [1580, 915], [22560, 1123], [727, 1264], [4566, 776], [128510, 987]],
  },
];

describe("combined-event scoring", () => {
  for (const r of RECORDS) {
    it(`matches ${r.who}, event by event`, () => {
      const points = r.marks.map(([value], i) => combinedPoints(COMBINED_EVENTS[r.event][i], value));
      expect(points).toEqual(r.marks.map(([, p]) => p));
      expect(points.reduce((a, b) => a + b, 0)).toBe(r.total);
    });
  }

  it("scores nothing, not a negative, short of the baseline", () => {
    const [sprint, jump] = COMBINED_EVENTS.decathlon;
    expect(combinedPoints(sprint, 18000)).toBe(0);
    expect(combinedPoints(sprint, 25000)).toBe(0);
    expect(combinedPoints(jump, 150)).toBe(0);
  });
});
