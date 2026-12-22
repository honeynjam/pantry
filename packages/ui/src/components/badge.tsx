import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "@pantry/ui/lib/utils";
import arc from "../arc/badge.module.css";

type BadgeVariant =
  "default" | "secondary" | "outline" | "success" | "warning" | "destructive" | "ghost";

/** Arc's badge tones (foundation.css sets the ink, tint and edge from data-tone). */
const TONE: Record<BadgeVariant, string> = {
  default: "blue",
  secondary: "neutral",
  outline: "neutral",
  success: "green",
  warning: "amber",
  destructive: "red",
  ghost: "neutral",
};

/**
 * A count or a state, not a category (use LabelChip for labels): Arc's badge pill. `sm` is 18px, the default
 * 22px.
 */
function Badge({
  className,
  variant = "secondary",
  size = "sm",
  render,
  ...props
}: useRender.ComponentProps<"span"> & { variant?: BadgeVariant; size?: "sm" | "md" }) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(
          "v2-badge gap-1 [&>svg]:pointer-events-none [&>svg]:size-3!",
          arc.badge,
          arc[size],
          variant === "ghost" && "border-transparent bg-transparent",
          className,
        ),
      },
      props,
    ),
    render,
    state: { slot: "badge", tone: TONE[variant], variant },
  });
}

export { Badge };
