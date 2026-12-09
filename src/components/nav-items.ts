export const NAV_ITEMS = [
  { href: "/", label: "Quests", icon: "quests" },
  { href: "/status", label: "Status", icon: "status" },
  { href: "/tracker", label: "Tracker", icon: "tracker" },
  { href: "/review", label: "Review", icon: "review" },
  { href: "/settings", label: "Settings", icon: "settings" },
] as const;

export type NavIcon = (typeof NAV_ITEMS)[number]["icon"];
