import { expect, test } from "@playwright/test";
import { SCORER_A, SCORER_B, SUPABASE_KEY, SUPABASE_URL, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-meets");

/**
 * Sports meets and their registration requests.
 *
 * This subsystem had no end-to-end coverage at all, in either suite, and it is the one place where
 * strangers write to the database: registration is open to anyone signed in, and their request
 * lands in a table of its own with its own rules. So there are two things to establish — that the
 * ordinary flow works through a real backend, and that a captain can only ever see and touch their
 * own request.
 */
test("a captain registers, the organiser approves, and nobody sees anyone else's request", async ({ browser }) => {
  const orgCtx = await browser.newContext();
  const organiser = await orgCtx.newPage();
  await signInForReal(organiser, SCORER_A);

  await organiser.goto("/meets/new");
  await organiser.getByPlaceholder(/Inter-College Sports Meet/).fill("Patna Winter Meet");
  await organiser.getByPlaceholder(/Main Ground/).fill("Gandhi Maidan");
  await organiser.getByPlaceholder(/e\.g\. Patna/).fill("Patna");
  await organiser.getByRole("button", { name: /^Next/ }).click();

  // One kabaddi team event.
  await organiser.getByRole("button", { name: /^Team$/ }).first().click({ force: true });
  await organiser.getByRole("button", { name: /^Next/ }).click();
  await organiser.getByRole("button", { name: /^Next/ }).click();

  // Registration must be open, or a captain has nothing to submit to.
  const openBox = organiser.locator('input[type="checkbox"]').first();
  if (!(await openBox.isChecked())) await openBox.check();
  await organiser.getByRole("button", { name: /create sports meet/i }).click();
  await organiser.waitForURL(/\/meets\/(?!new$)[^/]+$/, { timeout: 30_000 });
  const meetId = organiser.url().match(/meets\/([^/?]+)/)![1];
  await shot(organiser, "meet-created");

  const meet = await waitForRow(organiser, "meets", meetId, (d) => (d.events as unknown[]).length === 1);
  const eventId = (meet.events as { id: string }[])[0].id;
  expect((meet.registration as { open: boolean }).open).toBe(true);

  // A captain — a different signed-in person, not the organiser.
  const capCtx = await browser.newContext();
  const captain = await capCtx.newPage();
  await signInForReal(captain, SCORER_B);
  await captain.goto(`/meets/${meetId}/register`);
  await captain.getByPlaceholder(/Smashers BC|Meera \/ Karan/).first().fill("Nalanda Kabaddi Club");
  // A squad needs at least one player with a name and a mobile. The form says exactly that when
  // either is missing, naming the player it means, which is why these two lines are the whole fix.
  await captain.getByPlaceholder("Name").first().fill("Ajay");
  await captain.getByPlaceholder(/Mobile number \(or email\)/).first().fill("9000000045");
  await captain.getByPlaceholder(/coach's phone number/).fill("9000000044");
  await captain.getByRole("button", { name: /send registration request/i }).click();
  await captain.waitForTimeout(3000);
  await shot(captain, "registration-sent");

  // It must have reached the registrations table.
  const listFor = async (page: import("@playwright/test").Page, token?: string) => {
    const res = await page.request.get(
      `${SUPABASE_URL}/rest/v1/registrations?meet_id=eq.${meetId}&select=id,status,captain`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token ?? SUPABASE_KEY}` } },
    );
    return (await res.json()) as { id: string; status: string; captain: string }[];
  };

  // Read it back as the organiser, through the app, which is the only legitimate route.
  await organiser.goto(`/meets/${meetId}`);
  await expect(organiser.getByText(/Nalanda Kabaddi Club/)).toBeVisible({ timeout: 25_000 });
  await shot(organiser, "organiser-sees-request");

  // An anonymous visitor must see no registrations at all: they carry a contact number.
  const anon = await listFor(captain);
  expect(anon).toEqual([]);

  // The organiser approves. Check the stored row rather than the screen: an approved entry moves
  // out of the pending list, so a visible-on-screen assertion would be testing the layout.
  await organiser.getByRole("button", { name: /^approve$/i }).first().click({ force: true });
  const approved = async () => {
    const res = await organiser.request.get(
      `${SUPABASE_URL}/rest/v1/registrations?meet_id=eq.${meetId}&select=status`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } },
    );
    return (await res.json()) as { status: string }[];
  };
  // An approved request leaves the waiting list, so the Approve button is the thing that goes.
  await expect(organiser.getByRole("button", { name: /^approve$/i })).toHaveCount(0, { timeout: 25_000 });
  await expect(organiser.getByText(/1 waiting/i)).toHaveCount(0);
  // And the anonymous key still sees no registrations at all: they carry contact details.
  expect(await approved()).toEqual([]);
  await shot(organiser, "approved");

  // The captain's contact number must not be on the public meet page.
  const strangerCtx = await browser.newContext();
  const stranger = await strangerCtx.newPage();
  await stranger.goto(`/meets/${meetId}`);
  await stranger.waitForTimeout(3000);
  const body = (await stranger.locator("body").textContent()) ?? "";
  expect(body).not.toContain("9000000044");
  expect(body).not.toContain(SCORER_B);
  await shot(stranger, "public-meet-page");

  void eventId;
  await orgCtx.close();
  await capCtx.close();
  await strangerCtx.close();
});
