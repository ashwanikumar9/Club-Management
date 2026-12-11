import { expect, test } from "@playwright/test";

/**
 * The export endpoints exist and answer. In prototype mode there is no database, so the correct
 * answer is a clear 503 rather than an empty file that looks like "no matches played".
 */
test("match export reports that no database is configured", async ({ request }) => {
  const response = await request.get("/api/export/matches");
  expect(response.status()).toBe(503);
  expect(await response.json()).toMatchObject({ error: expect.stringContaining("No database") });
});

test("point export answers on the same terms", async ({ request }) => {
  expect((await request.get("/api/export/points?format=csv")).status()).toBe(503);
});

test("player career export answers on the same terms", async ({ request }) => {
  expect((await request.get("/api/export/players/card-riya")).status()).toBe(503);
});
