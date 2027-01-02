/**
 * Small pieces that were being written out by hand on every screen, a little differently each time.
 */
import { Glyph } from "@/components/Glyph";

/** Live, Finished, Final or Not started: one badge for every sport. */
export function StatusPill({
  status,
  testid,
  over = "Final",
  finished = false,
}: {
  status: "scheduled" | "live" | "closed";
  /** Play is over and nobody has closed it yet. It is not live, and the result can still be corrected. */
  finished?: boolean;
  testid?: string;
  /** What to call it when it is over. Athletics has rounds named "Final", so there it says "Finished". */
  over?: string;
}) {
  if (status === "live" && !finished) {
    return (
      <span data-testid={testid} className="pill pill-live">
        <span className="live-dot" aria-hidden="true" />
        Live
      </span>
    );
  }
  return (
    <span data-testid={testid} className="pill">
      {status === "closed" ? over : finished ? "Finished" : "Not started"}
    </span>
  );
}

/** First, second and third, as a numbered disc. Reads in any light, and is the same on every phone. */
export function Place({ place, size = "md" }: { place: number; size?: "md" | "lg" }) {
  const metal = place === 1 ? "place-1" : place === 2 ? "place-2" : place === 3 ? "place-3" : "";
  return (
    <span className={`place ${metal} ${size === "lg" ? "h-8 w-8 text-base" : "h-6 w-6 text-xs"}`} aria-label={`Place ${place}`}>
      {place}
    </span>
  );
}

/** Something that could not be done, and why. */
export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
      <Glyph name="warning" className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** The link back up, at the top of a page. */
export function BackLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Glyph name="back" className="h-4 w-4 shrink-0" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}
