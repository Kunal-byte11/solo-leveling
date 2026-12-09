import type { NavIcon as Name } from "./nav-items";

const PATHS: Record<Name, string> = {
  quests: "M5 4h14v16H5z M9 9h6 M9 13h6 M9 17h3",
  status: "M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z",
  tracker: "M4 19V9 M10 19V5 M16 19v-7 M22 19H2",
  review: "M4 5h16v14H4z M4 10h16 M9 5v14",
  settings: "M4 7h10 M18 7h2 M4 17h2 M10 17h10 M16 5v4 M8 15v4",
};

export function NavIcon({ name }: { name: Name }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="square"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
