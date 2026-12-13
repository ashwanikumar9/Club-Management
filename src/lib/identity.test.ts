import { describe, expect, it } from "vitest";
import { parseIdentity, displayIdentity } from "./identity";

const key = (input: string, cc?: string) => {
  const parsed = parseIdentity(input, cc);
  return parsed.ok ? parsed.key : parsed.error;
};

describe("parseIdentity", () => {
  it("matches the same mobile number however it is typed", () => {
    expect(key("98765 43210")).toBe("+919876543210");
    expect(key("098765-43210")).toBe("+919876543210");
    expect(key("+91 98765 43210", "44")).toBe("+919876543210");
    expect(key("0091 9876543210", "1")).toBe("+919876543210");
  });

  it("uses the selected country code", () => {
    expect(key("7700 900123", "44")).toBe("+447700900123");
    expect(key("07700 900123", "44")).toBe("+447700900123");
    expect(key("98012 34567", "977")).toBe("+9779801234567");
  });

  it("normalises emails and usernames", () => {
    expect(key(" Ravi@Example.COM ")).toBe("ravi@example.com");
    expect(key("@Court_1")).toBe("@court_1");
    expect(key("court_1")).toBe("@court_1");
  });

  it("rejects bad input", () => {
    expect(key("123")).toMatch(/too short/);
    expect(key("ravi@")).toMatch(/email/);
    expect(key("a b")).toMatch(/Usernames/);
  });
});

describe("displayIdentity", () => {
  it("masks a mobile number for anyone who is not its owner", () => {
    expect(displayIdentity("+919876543210", "+919000000001")).toBe("+91 ••••• 43210");
  });

  it("masks a mobile number for a signed-out visitor", () => {
    expect(displayIdentity("+919876543210", null)).toBe("+91 ••••• 43210");
  });

  it("masks an email", () => {
    expect(displayIdentity("riya.sharma@gmail.com")).toBe("r•••@gmail.com");
  });

  it("shows the viewer their own identity as 'you'", () => {
    expect(displayIdentity("+919876543210", "+919876543210")).toBe("you");
  });

  it("leaves a username alone, since it is not a contact", () => {
    expect(displayIdentity("@riya", null)).toBe("@riya");
  });

  it("returns an empty string for an empty identity rather than masking nothing", () => {
    expect(displayIdentity("", null)).toBe("");
  });
});
