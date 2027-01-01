/**
 * The app's icons.
 *
 * Emoji were doing this job, and they are a poor fit for an interface: they render differently on
 * every platform, carry their own colours that fight the palette, and sit on the text baseline
 * rather than on the grid. A trophy on one phone is gold and three-dimensional; on another it is a
 * flat outline. None of that is a choice anyone made.
 *
 * These are plain strokes on `currentColor`, so they take the colour of whatever they sit in and
 * look the same everywhere. Drawn at 24 and scaled by font size.
 */
export type GlyphName =
  | "match"
  | "trophy"
  | "medal"
  | "search"
  | "calendar"
  | "people"
  | "chart"
  | "clock"
  | "pin"
  | "chevron";

const PATHS: Record<GlyphName, React.ReactNode> = {
  // A plus, for starting something.
  match: <path d="M12 5v14M5 12h14" />,
  // A cup with handles on a stand.
  trophy: (
    <>
      <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
      <path d="M17 5h2.5a2.5 2.5 0 0 1 0 5H17M7 5H4.5a2.5 2.5 0 0 0 0 5H7" />
      <path d="M12 14v3M9 20h6M10 17h4" />
    </>
  ),
  // A medal on a ribbon.
  medal: (
    <>
      <path d="m8 3 2.5 5M16 3l-2.5 5" />
      <circle cx="12" cy="14" r="5" />
      <path d="m12 11.5 .9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3Z" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <path d="M16 6.5a3 3 0 0 1 0 5.8M17 14.5a6 6 0 0 1 4 5.5" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4.5l3 1.8" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  chevron: <path d="m9 5 7 7-7 7" />,
};

export function Glyph({ name, className = "h-[1.15em] w-[1.15em]" }: { name: GlyphName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
