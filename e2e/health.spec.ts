import { expect, test } from "@playwright/test";

test("the health route answers and reports the mode", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  const body = await response.json();
  // These tests run in prototype mode, so "not configured" is the correct answer here. Against a live
  // project the same route must report database: "ok".
  expect(body).toMatchObject({ status: "ok", mode: "prototype" });
});
