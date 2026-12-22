import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@pantry/ui/lib/utils";
import arc from "../arc/button.module.css";

/**
 * Arc's button (../arc/button.module.css) on Base UI's primitive: its fills, hairline, radius and hover steps come from
 * Arc's stylesheet, the heights from our density tokens. One blue `default` per view; everything else is
 * secondary (outlined surface) or ghost.
 */
const buttonVariants = cva(
  [
    arc.button,
    "group/button pressable shrink-0 cursor-default font-medium select-none",
    "aria-disabled:pointer-events-none aria-disabled:opacity-52",
    "aria-invalid:border-destructive",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ].join(" "),
  {
    variants: {
      variant: {
        // Hover goes a step darker in dark mode too (Arc's goes lighter), so the white label keeps its contrast.
        default: `${arc.primary} [--btn-step:black]`,
        secondary: arc.secondary,
        outline: arc.secondary,
        ghost: `${arc.ghost} aria-expanded:bg-accent aria-expanded:text-foreground`,
        destructive: arc.danger,
        link: `${arc.ghost} h-auto! min-h-0! rounded-xs! px-0! text-link! hover:bg-transparent! hover:underline hover:underline-offset-4 active:scale-100! active:bg-transparent!`,
      },
      size: {
        default: `${arc.sm} h-control min-h-control gap-1.5 [&_svg:not([class*='size-'])]:size-4`,
        xs: `${arc.sm} h-5 min-h-5 gap-1 rounded-xs px-1.5 text-xs [&_svg:not([class*='size-'])]:size-3`,
        sm: `${arc.sm} h-control-sm min-h-control-sm gap-1.5 rounded-[11px] px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3.5`,
        lg: `${arc.md} h-control-lg min-h-control-lg [&_svg:not([class*='size-'])]:size-4`,
        icon: `${arc.sm} size-control min-h-control p-0 [&_svg:not([class*='size-'])]:size-4`,
        "icon-xs": `${arc.sm} size-5 min-h-5 rounded-xs p-0 [&_svg:not([class*='size-'])]:size-3`,
        "icon-sm": `${arc.sm} size-control-sm min-h-control-sm rounded-sm p-0 [&_svg:not([class*='size-'])]:size-4`,
        "icon-lg": `${arc.md} size-control-lg min-h-control-lg p-0 [&_svg:not([class*='size-'])]:size-4`,
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
