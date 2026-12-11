import { expect, test } from "@playwright/test";
import { SCORER_A, signInForReal } from "./helpers";

/**
 * The report endpoints.
 *
 * The monthly job runs unattended with a shared secret and can read every confirmed email address
 * in the database, so it is the most valuable thing here to get past. The per-person endpoint is
 * the other side of the same coin: it must refuse to send somebody else's report to whoever asks.
 */
test("the monthly job refuses anyone without the right secret", async ({ page }) => {
  const noHeader = await page.request.get("/api/reports/monthly");
  expect([401, 503]).toContain(noHeader.status());

  const wrong = await page.request.get("/api/reports/monthly", {
    headers: { authorization: "Bearer not-the-secret" },
  });
  expect([401, 503]).toContain(wrong.status());

  // The dangerous shape: when the secret is unset, a naive check would compare against
  // "Bearer undefined" and let this through. The setup guard must answer first.
  for (const value of ["Bearer undefined", "Bearer null", "Bearer ", "Bearer "]) {
    const res = await page.request.get("/api/reports/monthly", { headers: { authorization: value } });
    expect([401, 503]).toContain(res.status());
    expect(await res.text()).not.toContain("@");
  }
});

test("a signed-out visitor cannot ask for a report", async ({ page }) => {
  const res = await page.request.post("/api/reports/send", {
    data: { kind: "player", id: "someone-elses-card" },
  });
  expect([401, 403, 503]).toContain(res.status());
  expect(await res.text()).not.toContain("@rallyscorer.app");
});

test("a signed-in person cannot ask for somebody else's report", async ({ page }) => {
  await signInForReal(page, SCORER_A);
  await page.goto("/");
  const res = await page.request.post("/api/reports/send", {
    data: { kind: "player", id: "a-card-that-is-not-mine" },
  });
  expect([401, 403, 503]).toContain(res.status());
});
