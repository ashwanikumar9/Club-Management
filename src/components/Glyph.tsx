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
  | "chevron"
  | "back"
  | "menu"
  | "close"
  | "bell"
  | "edit"
  | "mail"
  | "card"
  | "check"
  | "warning"
  | "undo"
  | "coin"
  | "shield"
  | "shirt"
  | "pulse"
  | "target"
  | "settings"
  | "swap"
  | "phone"
  | "star";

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
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16ZM10 21h4" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />,
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  // A player's card: a portrait beside two lines.
  card: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="8.5" cy="11" r="2" />
      <path d="M5.5 16a3 3 0 0 1 6 0M14.5 10H18M14.5 14H18" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  warning: <path d="M12 4 2.8 19.5h18.4L12 4ZM12 10v4.5M12 17.2v.1" />,
  undo: <path d="M4 9h10a5 5 0 0 1 0 10h-3M4 9l4-4M4 9l4 4" />,
  coin: (
    <>
      <ellipse cx="12" cy="12" rx="8" ry="8" />
      <path d="M9 9h6M9 12h6M9 9c5 0 5 5 0 5l4.5 3.5" />
    </>
  ),
  shield: <path d="M12 3 5 6v5.5c0 4.5 3 7.7 7 9.5 4-1.8 7-5 7-9.5V6l-7-3Z" />,
  shirt: <path d="M8 4 12 6l4-2 5 3.5-2.2 3.8L17 10.2V20H7v-9.8l-1.8 1.1L3 7.5 8 4Z" />,
  pulse: <path d="M3 12h4l2.5-6 4 12L16 12h5" />,
  target: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3.5" />
    </>
  ),
  settings: (
    <>
      <path d="M4 8h10M18 8h2M4 16h2M10 16h10" />
      <circle cx="16" cy="8" r="2" />
      <circle cx="8" cy="16" r="2" />
    </>
  ),
  swap: <path d="M7 4v14M7 18l-3-3M7 18l3-3M17 20V6M17 6l-3 3M17 6l3 3" />,
  phone: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
  star: <path d="m12 4 2.4 5 5.5.7-4 3.8 1 5.5-4.9-2.7L7.1 19l1-5.5-4-3.8 5.5-.7L12 4Z" />,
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
