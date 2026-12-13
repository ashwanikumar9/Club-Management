import { describe, expect, it } from "vitest";
import { possessive } from "@/lib/text";

describe("possessive team names", () => {
  it("adds an apostrophe alone to a name ending in s", () => {
    expect(possessive("Patna Pirates")).toBe("Patna Pirates'");
    expect(possessive("Railways")).toBe("Railways'");
  });

  it("adds apostrophe-s to everything else", () => {
    expect(possessive("Maharashtra")).toBe("Maharashtra's");
    expect(possessive("Bihar")).toBe("Bihar's");
  });

  it("does not care about case", () => {
    expect(possessive("WARRIORS")).toBe("WARRIORS'");
  });
});
