"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavIcon } from "./NavIcon";
import { NAV_ITEMS } from "./nav-items";

export function BottomNav() {
  const pathname = usePathname();
  if (pathname === "/login") return null;

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <div className="mx-auto max-w-5xl px-4">
      <ul className="flex border-x border-line">
        {NAV_ITEMS.map(({ href, label, icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-[68px] flex-col items-center justify-center gap-1 font-mono text-xs uppercase tracking-widest transition-colors ${
                  active
                    ? "bg-glow/10 text-glow"
                    : "text-muted hover:text-foreground/80"
                }`}
              >
                {active ? (
                  <span aria-hidden className="absolute inset-x-0 top-0 h-[2px] bg-glow shadow-[0_0_8px_var(--glow)]" />
                ) : null}
                <NavIcon name={icon} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
      </div>
    </nav>
  );
}
