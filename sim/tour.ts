import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { test, type Page } from "@playwright/test";

/**
 * A photograph of every screen, light and dark, at three widths, using the games that were played.
 *
 * Also measures what a picture cannot show: text that fails contrast, and anything running off the side.
 */
const ROUND = process.env.SIM_ROUND ?? "1";
const DATA = process.env.TOUR_DATA ?? ROUND;
const OUT = `artifacts/sim/tour-${process.env.TOUR_NAME ?? ROUND}`;
mkdirSync(OUT, { recursive: true });

const ORGANISER = "+919876543210";
const ME = "u_organiser001";
const everybody = new Map<string, unknown>();

type Store = Record<string, Record<string, Record<string, unknown>>>;
function played(): Store {
  const all: Store = {};
  const dir = `artifacts/sim/round-${DATA}/state`;
  for (const f of readdirSync(dir)) {
    // Each scenario was its own phone, with its own id for the same person. Here they are one.
    const raw = readFileSync(`${dir}/${f}`, "utf8");
    const people = JSON.parse((JSON.parse(raw) as Record<string, string>)["cm.people.v1"] ?? "[]") as { id: string; contact: string | null }[];
    const mine = people.find((p) => p.contact === ORGANISER)?.id;
    const s = JSON.parse(mine ? raw.replaceAll(mine, ME) : raw) as Record<string, string>;
    for (const p of JSON.parse(s["cm.people.v1"] ?? "[]") as { id: string }[]) everybody.set(p.id, p);
    for (const [k, v] of Object.entries(s)) {
      if (!/^cm\..*\.v\d$/.test(k) || /user|recent|city|Contacts|registrations|people/.test(k)) continue;
      try {
        all[k] = { ...all[k], ...JSON.parse(v) };
      } catch {
        // Not a collection.
      }
    }
  }
  return all;
}

const docs = (s: Store, key: string) => Object.values(s[key] ?? {}) as { id: string; status?: string; phase?: string; name?: string; title?: string }[];
const pick = (s: Store, key: string, want: (d: { status?: string; phase?: string; name?: string }) => boolean = () => true) => (docs(s, key).find(want) ?? docs(s, key)[0])?.id;

function screens(s: Store): [string, string][] {
  const closed = (d: { status?: string }) => d.status === "closed";
  const live = (d: { status?: string }) => d.status === "live";
  const out: [string, string | undefined, string?][] = [
    ["home", "/"],
    ["search", "/search"],
    ["players", "/players"],
    ["player-new", "/players/new"],
    ["teams", "/teams"],
    ["team-new", "/teams/new"],
    ["me", "/me"],
    ["match-new", "/matches/new"],
    ["tournament-new", "/tournaments/new"],
    ["meet-new", "/meets/new"],
    ["cricket-new", "/cricket/new"],
    ["football-new", "/football/new"],
    ["kabaddi-new", "/kabaddi/new"],
    ["khokho-new", "/khokho/new"],
    ["athletics-new", "/athletics/new"],
  ];
  const add = (name: string, base: string, id?: string, tail = "") => id && out.push([name, `${base}/${id}${tail}`]);
  add("rally-view", "/matches", pick(s, "cm.matches.v2", closed));
  add("rally-score", "/matches", pick(s, "cm.matches.v2", live), "/score");
  for (const [k, key] of [["kabaddi", "cm.kabaddi.v1"], ["khokho", "cm.khokho.v1"], ["football", "cm.football.v1"], ["cricket", "cm.cricket.v1"], ["athletics", "cm.athletics.v1"]]) {
    add(`${k}-view`, `/${k}`, pick(s, key, closed));
    add(`${k}-score`, `/${k}`, pick(s, key, live), "/score");
  }
  add("tournament-view", "/tournaments", pick(s, "cm.tournaments.v2", (t) => t.phase === "complete"));
  add("meet-view", "/meets", pick(s, "cm.meets.v1", (m) => m.name === "Winter Games"));
  add("meet-register", "/meets", pick(s, "cm.meets.v1"), "/register");
  add("player-card", "/players", pick(s, "cm.players.v1"));
  return out.filter((x): x is [string, string] => !!x[1]);
}

/** Text whose contrast against what is really behind it falls below the readable minimum. */
const contrast = (page: Page) =>
  page.evaluate(() => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 1;
    const ctx = cv.getContext("2d", { willReadFrequently: true })!;
    const rgba = (c: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const lum = (r: number[]) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r[0]) + 0.7152 * f(r[1]) + 0.0722 * f(r[2]);
    };
    const bad = new Map<string, number>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim();
      const el = walker.currentNode.parentElement;
      if (!text || !el || !el.checkVisibility?.()) continue;
      if (/^[\p{Emoji}\s]+$/u.test(text) && !/\d/.test(text)) continue;
      const cs = getComputedStyle(el);
      let bg = [255, 255, 255, 0];
      let gradient = false;
      let opacity = 1;
      for (let n: Element | null = el; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        opacity *= Number(s.opacity);
        if (s.backgroundImage !== "none") gradient = true;
        const c = rgba(s.backgroundColor);
        if (c[3] > 0 && bg[3] < 1) {
          const a = bg[3];
          bg = [0, 1, 2].map((i) => bg[i] * a + c[i] * (1 - a)).concat(Math.min(1, a + c[3] * (1 - a)));
        }
        if (bg[3] >= 0.99) break;
      }
      if (gradient || opacity < 0.99) continue;
      const fg = rgba(cs.color);
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (b + 0.05);
      const size = parseFloat(cs.fontSize);
      const need = size >= 24 || (size >= 18.6 && Number(cs.fontWeight) >= 700) ? 3 : 4.5;
      if (ratio < need) bad.set(`${text.slice(0, 30)} ${ratio.toFixed(1)}:1`, ratio);
    }
    return [...bad.keys()].slice(0, 12);
  });

const store = played();
const notes: string[] = [];
for (const scheme of ["light", "dark"] as const) {
  for (const width of [320, 412, 1280]) {
    if (scheme === "dark" && width === 1280) continue;
    test(`${scheme} ${width}`, async ({ browser }) => {
      const ctx = await browser.newContext({ baseURL: "http://localhost:3126", viewport: { width, height: 860 }, deviceScaleFactor: 2, colorScheme: scheme });
      const page = await ctx.newPage();
      await page.goto("/");
      await page.evaluate(([s, people]) => {
        for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
        localStorage.setItem("cm.people.v1", JSON.stringify(people));
        localStorage.setItem("cm.user.v1", "+919876543210");
      }, [store, [...everybody.values()]] as const);
      for (const [name, path] of screens(store)) {
        await page.goto(path);
        await page.waitForTimeout(350);
        await page.screenshot({ path: `${OUT}/${name}-${scheme}-${width}.png`, fullPage: false });
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        // The page alone: the menu shows people their own number, and the card forms what they are typing.
        const said = (await page.locator("main").innerText()).match(/\+\d{8,15}|[^\s@•(]+@[^\s@]+\.[a-z]{2,}|\bu_[a-z0-9]{6,}|(?<=^|\s)…(?=\s|$)/gim) ?? [];
        if (said.length && !/^(me|player-new|meet-register)$/.test(name)) notes.push(`${scheme} ${width} ${name}: shows ${[...new Set(said)].join(", ")}`);
        if (over > 1) notes.push(`${scheme} ${width} ${name}: ${over}px wider than the screen`);
        if (width === 412) for (const c of await contrast(page)) notes.push(`${scheme} ${name}: low contrast "${c}"`);
      }
      await ctx.close();
      console.log(notes.splice(0).join("\n"));
    });
  }
}
