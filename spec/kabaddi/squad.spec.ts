/**
 * Parsing a pasted kabaddi squad.
 *
 * The format has to survive what an organiser actually types on a phone at the side of a mat, and
 * the mobile number matters: without it a player is scored but earns no card, so their Super 10s
 * stay with the match instead of following them.
 */
import { describe, expect, it } from "vitest";
import { parseSquad } from "../../src/app/kabaddi/new/NewKabaddiForm";

describe("names and jerseys", () => {
  it("reads one player per line", () => {
    expect(parseSquad("Pardeep\nManinder").map((p) => p.name)).toEqual(["Pardeep", "Maninder"]);
  });

  it("reads a leading number as a jersey", () => {
    expect(parseSquad("7 Pardeep")[0]).toMatchObject({ jersey: "7", name: "Pardeep" });
  });

  it("accepts a dot or bracket after the jersey", () => {
    expect(parseSquad("7. Pardeep")[0]).toMatchObject({ jersey: "7", name: "Pardeep" });
    expect(parseSquad("7) Pardeep")[0]).toMatchObject({ jersey: "7", name: "Pardeep" });
  });

  it("ignores blank lines", () => {
    expect(parseSquad("Pardeep\n\n\nManinder")).toHaveLength(2);
  });

  it("keeps a two-word name intact", () => {
    expect(parseSquad("7 Pardeep Narwal")[0].name).toBe("Pardeep Narwal");
  });
});

describe("contacts", () => {
  it("reads a trailing mobile number", () => {
    // Normalised to international form, which is what player cards store.
    expect(parseSquad("7 Pardeep 9876543210")[0]).toMatchObject({
      jersey: "7",
      name: "Pardeep",
      contact: "+919876543210",
    });
  });

  it("reads a mobile written with spaces", () => {
    expect(parseSquad("Pardeep 98765 43210")[0].contact).toBe("+919876543210");
  });

  it("accepts a comma before the mobile", () => {
    expect(parseSquad("7 Pardeep, 9876543210")[0]).toMatchObject({ name: "Pardeep", contact: "+919876543210" });
  });

  it("reads an email as the contact", () => {
    expect(parseSquad("Pardeep pardeep@example.com")[0].contact).toBe("pardeep@example.com");
  });

  it("leaves the contact unset when there is none", () => {
    expect(parseSquad("7 Pardeep")[0].contact).toBeUndefined();
  });

  it("does not mistake a jersey for a contact", () => {
    const row = parseSquad("7 Pardeep")[0];
    expect(row).toMatchObject({ jersey: "7", name: "Pardeep" });
    expect(row.contact).toBeUndefined();
  });

  it("keeps the name free of the contact", () => {
    expect(parseSquad("Pardeep Narwal 9876543210")[0].name).toBe("Pardeep Narwal");
  });
});

describe("normalising", () => {
  it("keeps a number already in international form", () => {
    expect(parseSquad("Pardeep +919876543210")[0].contact).toBe("+919876543210");
  });

  it("drops a contact that is not a valid mobile or email, rather than failing the whole paste", () => {
    const row = parseSquad("Pardeep 12")[0];
    expect(row.name).toContain("Pardeep");
    expect(row.contact).toBeUndefined();
  });
});
