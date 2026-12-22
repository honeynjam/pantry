import type { ReactNode } from "react";

/** A page with nothing on it: a quiet icon, what's true, what to do next, and at most one action. */
export function EmptyState({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <span className="text-muted-foreground mb-3 [&>svg]:size-6" aria-hidden>
        {icon}
      </span>
      <p className="text-foreground text-lg font-medium text-balance">{title}</p>
      {description && (
        <p className="text-text-secondary mt-1 max-w-sm text-sm text-pretty">{description}</p>
      )}
      {children && <div className="mt-4 flex items-center gap-2">{children}</div>}
    </div>
  );
}
