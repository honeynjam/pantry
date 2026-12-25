import { cn } from "@pantry/ui/lib/utils";
import type { ComponentProps, ReactNode } from "react";

/** One settings page: title, one-line description, then its groups. */
export function SettingsPanel({
  title,
  description,
  lead,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  /** Beside the title: a chef's face. */
  lead?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex w-full max-w-2xl flex-col gap-8">
      <div className={cn("flex gap-4", lead ? "items-center" : "items-start")}>
        {lead}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-foreground text-lg">{title}</h2>
          {description && <p className="text-text-secondary text-sm text-pretty">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}

/** A titled block inside a settings page. */
export function SettingsGroup({
  title,
  hint,
  actions,
  children,
  className,
}: {
  title: string;
  hint?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col gap-2", className)} aria-label={title}>
      <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-0.5">
        <h3 className="text-foreground text-sm tracking-normal">{title}</h3>
        {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
        {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** Hairline-bordered list of rows. */
export function SettingsList({ className, ...props }: ComponentProps<"ul">) {
  return (
    <ul
      className={cn(
        "divide-border-subtle border-border bg-surface flex flex-col divide-y overflow-hidden rounded-lg border",
        className,
      )}
      {...props}
    />
  );
}

export function SettingsRow({ className, ...props }: ComponentProps<"li">) {
  return (
    <li
      className={cn("flex min-h-12 items-center gap-3 px-4 py-1.5 text-sm", className)}
      {...props}
    />
  );
}

/** Quiet empty line inside a list. */
export function SettingsEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="border-border text-muted-foreground rounded-lg border border-dashed px-4 py-3.5 text-sm">
      {children}
    </div>
  );
}
