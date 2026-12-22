import { brand } from "@pantry/backend/brand";
import { LogoMark } from "@pantry/ui/components/logo-mark";
import { cn } from "@pantry/ui/lib/utils";
import type { ReactNode } from "react";

/** Links in a page's quiet lines ("Have an invite? Create your account"). */
export const QUIET_LINK =
  "text-foreground decoration-border-strong underline underline-offset-4 hover:decoration-current";

/**
 * The pages before the app: product mark, title and one form on a raised card, with a line under it for the
 * other way in. On a phone the card fills the screen instead of floating.
 */
export function AuthLayout({
  title,
  description,
  children,
  footer,
  wide = false,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <main className="bg-canvas max-sm:bg-page flex min-h-svh flex-col items-center gap-6 sm:justify-center sm:p-10">
      <div
        className={cn(
          "sm:bg-page sm:border-border sm:shadow-raised flex w-full flex-col gap-6 px-6 pt-12 pb-2 sm:rounded-2xl sm:p-8",
          wide ? "sm:max-w-md" : "sm:max-w-[23.5rem]",
        )}
      >
        <div className="flex flex-col items-start gap-5">
          <LogoMark name={brand.name} size="lg" />
          <div className="flex flex-col gap-1">
            <h1 className="text-foreground text-2xl">{title}</h1>
            {description && (
              <p className="text-text-secondary text-sm text-pretty">{description}</p>
            )}
          </div>
        </div>
        {children}
      </div>
      {footer && (
        <p className="text-text-secondary px-6 text-center text-sm max-sm:w-full max-sm:text-left">
          {footer}
        </p>
      )}
    </main>
  );
}
