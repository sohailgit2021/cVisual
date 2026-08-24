import type { ReactNode } from "react";

interface PanelProps {
  title: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  subtitle?: string;
}

export function Panel({
  title,
  icon,
  actions,
  children,
  className = "",
  bodyClassName = "",
  subtitle,
}: PanelProps) {
  return (
    <section className={`panel flex min-h-0 flex-col ${className}`} aria-label={title}>
      <header className="flex items-center justify-between gap-3 border-b border-white/5 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {icon}
          <h2 className="panel-title truncate">{title}</h2>
          {subtitle ? (
            <span className="truncate text-[11px] text-slate-500">{subtitle}</span>
          ) : null}
        </div>
        {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
      </header>
      <div className={`min-h-0 flex-1 overflow-auto p-4 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function EmptyHint({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-6 text-center text-xs text-slate-500">
      {children}
    </p>
  );
}
