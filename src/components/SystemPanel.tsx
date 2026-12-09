import type { ReactNode } from "react";

type Props = {
  title: string;
  children: ReactNode;
  className?: string;
  accent?: boolean;
};

export function SystemPanel({ title, children, className = "", accent = false }: Props) {
  return (
    <section data-accent={accent} className={`system-panel p-4 ${className}`}>
      <h2 className="system-title mb-3 text-[13px]">{title}</h2>
      {children}
    </section>
  );
}
