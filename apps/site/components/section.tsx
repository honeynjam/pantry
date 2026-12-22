import * as React from "react";
import { cn } from "@pantry/ui/lib/utils";

export function Container({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("mx-auto w-full max-w-[75rem] px-5 sm:px-8", className)}>{children}</div>
  );
}

export function Section({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={cn("py-14 sm:py-20 lg:py-24", className)}>
      <Container>{children}</Container>
    </section>
  );
}

export function SectionHeader({
  title,
  lede,
  className,
}: {
  title: string;
  lede?: string;
  className?: string;
}) {
  return (
    <div className={cn("max-w-2xl", className)}>
      <h2 className="font-display text-headline">{title}</h2>
      {lede && <p className="text-lede text-text-secondary mt-4 text-pretty">{lede}</p>}
    </div>
  );
}
