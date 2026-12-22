import * as React from "react";
import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@pantry/ui/components/button";
import { cn } from "@pantry/ui/lib/utils";
import { hero, links } from "@/lib/content";
import { ConvexLogo, GitHubLogo, VercelLogo } from "./logos";

/** The app's buttons, with a taller one for the landing page (the important marks beat the size variant's height). */
const tall = "h-11! min-h-11! px-5 text-lg";

/** The page's one blue button. In a header it's `outline`, so the page keeps its own. */
export function DeployButton({
  size = "lg",
  variant = "default",
  className,
}: {
  size?: "sm" | "lg";
  variant?: "default" | "outline";
  className?: string;
}) {
  return (
    <a
      href={links.deploy}
      className={cn(
        buttonVariants({ variant, size: size === "lg" ? "lg" : "default" }),
        size === "lg" && tall,
        "cursor-pointer gap-2",
        className,
      )}
    >
      <VercelLogo className="size-3.5" />
      {size === "sm" ? hero.primaryShort : hero.primary}
    </a>
  );
}

function GitHubButton({ className }: { className?: string }) {
  return (
    <a
      href={links.repo}
      className={cn(
        buttonVariants({ variant: "outline", size: "lg" }),
        tall,
        "cursor-pointer gap-2",
        className,
      )}
    >
      <GitHubLogo />
      {hero.secondary}
    </a>
  );
}

function DemoLink() {
  if (!links.demo) return null;
  return (
    <a
      href={links.demo}
      className="text-link inline-flex h-11 items-center gap-1.5 px-2 text-lg underline-offset-4 hover:underline"
    >
      {hero.demo}
      <ArrowRight className="size-4" />
    </a>
  );
}

export function CtaRow({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      <DeployButton />
      <GitHubButton />
      <DemoLink />
    </div>
  );
}

/** "Open source. Runs on your own ▲ Vercel and ◆ Convex" */
export function RunsOn({ className }: { className?: string }) {
  return (
    <p
      className={cn(
        "text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-base",
        className,
      )}
    >
      {hero.runsOn}
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span className="text-foreground inline-flex items-center gap-1">
          <VercelLogo className="size-3.5" />
          Vercel
        </span>
        and
        <span className="text-foreground inline-flex items-center gap-1">
          <ConvexLogo className="size-3.5" />
          Convex
        </span>
      </span>
    </p>
  );
}
