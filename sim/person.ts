import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";

export type Kind = "normal" | "edge" | "failing";

const ROUND = process.env.SIM_ROUND ?? "1";
export const OUT = `artifacts/sim/round-${ROUND}`;
mkdirSync(`${OUT}/shots`, { recursive: true });
mkdirSync(`${OUT}/state`, { recursive: true });

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);

/**
 * Somebody using the app on a phone.
 *
 * Every tap is a real one: Playwright refuses a control that is covered, off screen or disabled,
 * exactly as a thumb would. `force: true` is never used here, because a forced click lands on
 * things a person cannot reach and then reports that they work.
 */
export class Person {
  private n = 0;
  constructor(
    readonly page: Page,
    readonly sport: string,
    readonly scenario: string,
  ) {
    page.on("pageerror", (e) => this.log("edge", "No crash on the page", "no uncaught error", `uncaught: ${e.message.slice(0, 200)}`, false));
    page.on("console", (m) => {
      if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text()))
        this.log("edge", "No error in the console", "clean console", m.text().slice(0, 200), false);
    });
  }

  private log(kind: Kind, title: string, expected: string, actual: string, ok: boolean, shot?: string) {
    appendFileSync(
      `${OUT}/results.jsonl`,
      JSON.stringify({ sport: this.sport, scenario: this.scenario, kind, title, expected, actual, ok, shot }) + "\n",
    );
  }

  async shot(name: string, full = false) {
    this.n += 1;
    const file = `shots/${slug(this.sport)}-${slug(this.scenario)}-${String(this.n).padStart(2, "0")}-${slug(name)}.png`;
    await this.page.screenshot({ path: `${OUT}/${file}`, fullPage: full });
    return file;
  }

  /**
   * One thing a person would look for. `look` returns what is actually on screen; the check passes
   * when it matches. A miss is written down with a picture and the game goes on.
   */
  async check(kind: Kind, title: string, expected: string | RegExp, look: () => Promise<string>, opts: { shot?: boolean } = {}): Promise<boolean> {
    let actual = "";
    let ok = false;
    const until = Date.now() + 2500;
    do {
      try {
        actual = (await look()).replace(/\s+/g, " ").trim();
      } catch (e) {
        actual = `not on screen (${String((e as Error).message).split("\n")[0].slice(0, 120)})`;
      }
      ok = typeof expected === "string" ? actual === expected : expected.test(actual);
      if (!ok) await this.page.waitForTimeout(150);
    } while (!ok && Date.now() < until);
    const shot = !ok || opts.shot ? await this.shot(title, !ok) : undefined;
    this.log(kind, title, String(expected), actual.slice(0, 260), ok, shot);
    return ok;
  }

  async truth(kind: Kind, title: string, expected: string, ok: boolean, actual: string, shot = false) {
    const file = !ok || shot ? await this.shot(title, !ok) : undefined;
    this.log(kind, title, expected, actual.slice(0, 260), ok, file);
    return ok;
  }

  /** Plays a scenario, writing down the step a person would have got stuck on instead of throwing. */
  async play(body: () => Promise<void>) {
    try {
      await body();
    } catch (e) {
      const why = String((e as Error).message).replace(/\u001b\[[0-9;]*m/g, "").split("\n").filter(Boolean).slice(0, 3).join(" | ").slice(0, 300);
      const shot = await this.shot("stuck here", true).catch(() => undefined);
      this.log("normal", "The scenario can be played to the end", "no dead end", `stuck: ${why}`, false, shot);
    }
    // What was played is kept, so the tour can photograph every screen with real games on it.
    const state = await this.page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage)))).catch(() => "{}");
    writeFileSync(`${OUT}/state/${slug(this.sport)}-${slug(this.scenario)}.json`, state);
  }

  tid(id: string): Locator {
    return this.page.getByTestId(id);
  }
  async text(id: string) {
    return this.tid(id).first().innerText({ timeout: 1500 });
  }
  async tap(what: string | Locator) {
    const target = typeof what === "string" ? this.tid(what).first() : what.first();
    await target.click();
  }
  async button(name: string | RegExp) {
    await this.page.getByRole("button", { name }).first().click();
  }
  /** Two taps, for the controls that ask for a second one. */
  async confirm(id: string) {
    await this.tap(id);
    await expect(this.tid(id).first()).toContainText(/again/i);
    await this.tap(id);
  }
  async count(id: string) {
    return this.tid(id).count();
  }
  async main() {
    return this.page.locator("main").innerText();
  }

  async signIn(identity = "9876543210") {
    await this.page.goto("/");
    await this.page.getByRole("button", { name: /^sign in$/i }).first().click();
    await this.page.getByPlaceholder(/mobile number, email or username/i).fill(identity);
    await this.page.getByRole("button", { name: /^sign in$/i }).last().click();
    await expect(this.page.getByRole("button", { name: /signed in/i }).first()).toBeVisible();
    await this.giveName("Coach Rao");
  }

  /** Everybody is asked their name the first time they come in. */
  async giveName(name: string) {
    const add = this.page.getByRole("button", { name: /add your name/i });
    const form = this.tid("profile-form");
    if (!(await form.isVisible().catch(() => false)) && (await add.count())) await add.click();
    if (!(await form.isVisible().catch(() => false))) return;
    await form.getByLabel("Your name").fill(name);
    await form.getByRole("button", { name: /^save$/i }).click();
    await expect(this.page.getByRole("button", { name: `Signed in as ${name}` })).toBeVisible();
  }

  /** Somebody else picks up a phone: same storage, another identity. */
  async become(identity: string | null) {
    await this.page.evaluate((who) => {
      for (const s of [sessionStorage, localStorage]) {
        s.removeItem("cm.user.v1");
        if (who) s.setItem("cm.user.v1", who);
      }
    }, identity);
    await this.page.reload();
  }

  /** The page must not scroll sideways, and controls must be big enough for a thumb. */
  async layout(where: string) {
    const r = await this.page.evaluate(() => {
      const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      const small: string[] = [];
      for (const el of Array.from(document.querySelectorAll("main button, main a"))) {
        const b = el.getBoundingClientRect();
        if (b.width && b.height && (b.height < 24 || b.width < 24)) small.push(`${(el.textContent ?? "").trim().slice(0, 24) || el.getAttribute("aria-label")} ${Math.round(b.width)}x${Math.round(b.height)}`);
      }
      return { over, small };
    });
    await this.truth("edge", `${where}: nothing runs off the side`, "no sideways scroll", r.over <= 1, `${r.over}px over`);
    return r;
  }
}

export const squad = (prefix: string, n: number, from = 1) =>
  Array.from({ length: n }, (_, i) => `${from + i} ${prefix}${i + 1}`).join("\n");
