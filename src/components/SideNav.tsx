"use client";

import { Glyph, type GlyphName } from "@/components/Glyph";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { pendingFor } from "@/lib/meet/registration";
import { useMeets, useRegistrations, useUser } from "@/lib/store";

/** Requests waiting for this person's decision, across every meet they run. */
export function usePendingRequests() {
  const user = useUser();
  const meets = useMeets();
  const regs = useRegistrations();
  return meets ? pendingFor(Object.values(meets), regs, user) : [];
}

interface NavLink {
  href: string;
  label: string;
  icon: GlyphName;
  hint?: string;
}

/**
 * The menu, grouped so each heading answers "why would I tap anything under here".
 *
 * Every link carries a line saying what it leads to. A club secretary opening this for the first
 * time should not have to tap something to find out whether it was the thing they wanted.
 */
const GROUPS: { title: string; links: NavLink[] }[] = [
  {
    title: "Start something",
    links: [
      { href: "/matches/new", label: "New match", icon: "match", hint: "Any sport, scored live, one match" },
      { href: "/tournaments/new", label: "New tournament", icon: "trophy", hint: "League, knockout or groups, with a table" },
      { href: "/meets/new", label: "New sports meet", icon: "medal", hint: "Several sports at once, teams register themselves" },
      { href: "/ties/new", label: "New team tie", icon: "swap", hint: "Badminton or table tennis, several rubbers, one result" },
      { href: "/teams/new", label: "New team", icon: "shield", hint: "A squad you reuse, with an invite link" },
    ],
  },
  {
    title: "Look things up",
    links: [
      { href: "/", label: "Home", icon: "pulse", hint: "Live now, your events, upcoming and results" },
      { href: "/search", label: "Search", icon: "search", hint: "Find a match, a player or a team by name" },
      { href: "/players", label: "Players", icon: "people", hint: "Every player card, with their career record" },
      { href: "/teams", label: "Teams", icon: "shirt", hint: "Squads already saved" },
      { href: "/me", label: "My card", icon: "card", hint: "Your own record across every sport" },
    ],
  },
  {
    title: "Before the day",
    links: [
      { href: "/check", label: "Pre-event check", icon: "check", hint: "Checks sign-in, the database and the sync queue" },
    ],
  },
];

const LINKS: NavLink[] = GROUPS.flatMap((g) => g.links);

/** The menu button in the header and the slide-in menu it opens. */
export function SideNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // The longest link the current page sits under, so /teams/new lights up "Create a team" and not "Teams" too.
  const current = LINKS.map((l) => l.href)
    .filter((h) => (h === "/" ? pathname === "/" : pathname === h || pathname.startsWith(`${h}/`)))
    .sort((a, b) => b.length - a.length)[0];
  const pending = usePendingRequests();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={pending.length ? `Menu, ${pending.length} registration requests waiting` : "Menu"}
        aria-expanded={open}
        className="relative -ml-1 grid h-9 w-9 place-items-center rounded-lg text-xl hover:bg-surface-2"
      >
        <Glyph name="menu" className="h-6 w-6" />
        {pending.length > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger-fill px-1 text-[10px] font-bold text-white">
            {pending.length}
          </span>
        )}
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Menu">
            <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
            <nav className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-surface p-3 shadow-xl">
              <div className="mb-2 flex items-center justify-between px-2 py-1">
                <span className="font-semibold">Khelfolio</span>
                <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="grid h-8 w-8 place-items-center rounded-lg hover:bg-surface-2">
                  <Glyph name="close" className="h-4 w-4" />
                </button>
              </div>
              {pending.length > 0 && (
                <Link href={`/meets/${pending[0].meetId}#requests`} onClick={() => setOpen(false)} className="mb-2 rounded-xl bg-live/10 px-3 py-2.5 text-sm font-semibold text-live">
                  <span className="flex items-center gap-2">
                    <Glyph name="bell" /> {pending.length} registration request{pending.length > 1 ? "s" : ""} waiting
                  </span>
                </Link>
              )}
              {GROUPS.map((group) => (
                <div key={group.title} className="mb-3">
                  <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                    {group.title}
                  </p>
                  <ul className="space-y-0.5">
                    {group.links.map((l) => {
                      const active = l.href === current;
                      return (
                        <li key={l.href}>
                          <Link
                            href={l.href}
                            onClick={() => setOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${active ? "bg-surface-2 font-semibold" : "hover:bg-surface-2"}`}
                          >
                            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${active ? "bg-accent/15 text-accent" : "bg-surface-2 text-muted"}`}>
                              <Glyph name={l.icon} className="h-5 w-5" />
                            </span>
                            <span className="min-w-0">
                              <span className="block">{l.label}</span>
                              {l.hint && <span className="block text-xs text-muted">{l.hint}</span>}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>
          </div>,
          document.body,
        )}
    </>
  );
}
