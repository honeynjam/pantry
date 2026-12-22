import { cn } from "@pantry/ui/lib/utils";

/**
 * A single key: Arc's small key cap, resting on a hairline ledge. On a filled button or a tooltip it takes
 * their ink instead.
 */
function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "bg-surface text-text-secondary dark:bg-popover text-2xs pointer-events-none inline-flex h-[1.125rem] w-fit min-w-[1.125rem] items-center justify-center gap-0.5 rounded-xs border border-[color-mix(in_oklab,var(--foreground)_13%,var(--surface))] px-1 font-sans leading-none font-medium tabular-nums select-none",
        "shadow-[0_1px_0_color-mix(in_oklab,var(--foreground)_17%,var(--surface))] dark:shadow-[0_1px_0_oklch(0_0_0/0.5)]",
        "in-data-[slot=tooltip-content]:text-background in-data-[slot=tooltip-content]:border-[color-mix(in_oklab,var(--background)_30%,var(--foreground))] in-data-[slot=tooltip-content]:bg-transparent in-data-[slot=tooltip-content]:shadow-none",
        "in-[[data-slot=button][data-variant=default]]:text-primary-foreground in-[[data-slot=button][data-variant=default]]:border-[color-mix(in_oklab,var(--primary-foreground)_30%,transparent)] in-[[data-slot=button][data-variant=default]]:bg-transparent in-[[data-slot=button][data-variant=default]]:shadow-none",
        "[&_svg:not([class*='size-'])]:size-3",
        className,
      )}
      {...props}
    />
  );
}

function KbdGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-0.5 font-sans", className)}
      {...props}
    />
  );
}

export { Kbd, KbdGroup };
