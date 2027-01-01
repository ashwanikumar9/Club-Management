import { expect, type Page } from "@playwright/test";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const REF = SUPABASE_URL.replace("https://", "").split(".")[0];
const PASSWORD = process.env.TEST_USER_PASSWORD!;

export const SCORER_A = "scorer-a@rallyscorer.app";
export const SCORER_B = "scorer-b@rallyscorer.app";

/**
 * Signs in for real.
 *
 * The app's only sign-in is a one-time code sent by SMS or email, which a test cannot receive. So the
 * test asks the same auth server for the same kind of session using a password grant, then puts it
 * where the Supabase client looks for it. Everything after this point is the real thing: a real JWT,
 * real row-level security, real rejections if the policies are wrong.
 */
export async function signInForReal(page: Page, email: string) {
  const res = await page.request.post(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    data: { email, password: PASSWORD },
  });
  if (!res.ok()) throw new Error(`could not mint a session for ${email}: ${await res.text()}`);
  const session = await res.json();
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key as string, value as string),
    [`sb-${REF}-auth-token`, JSON.stringify(session)],
  );
}

/** A token for asking the database things the way the app would for this person. */
export async function tokenFor(page: Page, email: string) {
  const res = await page.request.post(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    data: { email, password: PASSWORD },
  });
  return (await res.json()).access_token as string;
}

/** Calls a database function as somebody, or as a visitor without a token. */
export async function rpc(page: Page, name: string, args: object, token?: string) {
  return page.request.post(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    data: args,
  });
}

/** What records call the person who signs in with this address, and the username others add them by. */
export async function personOf(page: Page, email: string): Promise<{ id: string; username: string; token: string }> {
  const token = await tokenFor(page, email);
  const [me] = (await (await rpc(page, "ensure_me", {}, token)).json()) as { person: string; handle: string }[];
  return { id: me.person, username: me.handle, token };
}

/** The app knows who is holding the phone. Until it has been told once, going offline leaves it signed out. */
export const recognised = (page: Page) => expect(page.getByRole("button", { name: /^signed in/i })).toBeVisible({ timeout: 20_000 });

export function shotter(prefix: string) {
  let n = 0;
  return async (page: Page, name: string) => {
    n += 1;
    await page.getByText(/^Loading…$/).waitFor({ state: "detached", timeout: 20_000 }).catch(() => undefined);
    const file = `artifacts/screenshots-remote/${prefix}-${String(n).padStart(2, "0")}-${name}.png`;
    await page.screenshot({ path: file });
    return file;
  };
}

/**
 * Reads a document straight from the database.
 *
 * A UI assertion is not evidence that anything was saved: the app keeps a local copy, and on reload
 * it prefers that copy when it is newer than the server's. So a match can read 10–0 and "Final" on
 * the scorer's phone while the database still holds a half-finished match, and every other device
 * sees the half-finished one. Tests that only look at the screen cannot tell those apart.
 */
export async function readRow(page: import("@playwright/test").Page, collection: string, id: string) {
  const res = await page.request.get(
    `${SUPABASE_URL}/rest/v1/documents?collection=eq.${collection}&id=eq.${id}&select=version,data`,
    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } },
  );
  const rows = await res.json();
  return rows[0] as { version: number; data: Record<string, unknown> } | undefined;
}

/**
 * Waits until the stored document satisfies a condition.
 *
 * Writes are queued one at a time per document, so after a burst of scoring the database trails the
 * screen for a moment. Polling rather than sleeping keeps the test honest: it still proves the row
 * really arrived, without inventing a fixed delay that is either flaky or needlessly slow.
 */
export async function waitForRow(
  page: import("@playwright/test").Page,
  collection: string,
  id: string,
  until: (data: Record<string, unknown>) => boolean,
  timeoutMs = 45_000,
) {
  const deadline = Date.now() + timeoutMs;
  let last: Record<string, unknown> | undefined;
  while (Date.now() < deadline) {
    const row = await readRow(page, collection, id);
    last = row?.data;
    if (last && until(last)) return last;
    await page.waitForTimeout(1000);
  }
  throw new Error(`document ${collection}/${id} never reached the expected state; last seen: ${JSON.stringify(last).slice(0, 300)}`);
}

/** Finds a kabaddi match in the database by the name of side A, for cases where the id is unreachable. */
export async function findKabaddiByTeam(page: import("@playwright/test").Page, name: string) {
  const res = await page.request.get(
    `${SUPABASE_URL}/rest/v1/documents?collection=eq.kabaddi&data->sides->A->>name=eq.${encodeURIComponent(name)}&select=id,version`,
    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } },
  );
  return (await res.json()) as { id: string; version: number }[];
}

/**
 * Taps a control that asks for a second tap before it acts, the same two taps a scorer makes.
 * Closing a match and ending a half arm first and run second, so a stray thumb cannot end a match.
 */
export async function confirmTap(page: Page, testid: string) {
  const button = page.getByTestId(testid);
  await button.click({ force: true });
  await expect(button).toContainText(/Tap again/i);
  await button.click({ force: true });
}
