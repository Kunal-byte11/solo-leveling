export function PageTitle({ children, kicker }: { children: string; kicker?: string }) {
  return (
    <header>
      {kicker ? <p className="system-title mb-1 text-[13px]">{kicker}</p> : null}
      <h1 className="page-title">{children}</h1>
    </header>
  );
}
