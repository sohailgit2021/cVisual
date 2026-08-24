import Link from "next/link";
import type { ReactNode } from "react";

const LINKS = [
  { href: "/playground", label: "Workspace" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/challenges", label: "Challenges" },
];

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2" aria-label="CVisual home">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[color:var(--color-exec)] to-[color:var(--color-scope)] text-[13px] font-black text-white shadow-[0_0_20px_-6px_var(--color-exec)]">
        C
      </span>
      <span className="text-sm font-semibold tracking-tight text-slate-100">
        CVisual
        <span className="ml-1.5 hidden text-[10px] font-normal uppercase tracking-[0.18em] text-slate-500 sm:inline">
          see your code run
        </span>
      </span>
    </Link>
  );
}

export function TopNavigation({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/5 bg-[color:var(--color-ink-950)]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 w-full max-w-[1800px] items-center gap-4 px-4">
        <Logo />
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-1.5 text-[13px] text-slate-400 transition-colors hover:bg-white/5 hover:text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-exec)]"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex min-w-0 items-center gap-2">{children}</div>
      </div>
    </header>
  );
}
