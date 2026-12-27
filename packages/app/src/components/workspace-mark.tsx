"use client";

import { LogoMark } from "@pantry/ui/components/logo-mark";
import { cn } from "@pantry/ui/lib/utils";
import { useState } from "react";

/**
 * The workspace's mark: the icon setup took from the owner's website when there is one, on a
 * light tile so dark and transparent icons read in both themes; the letter mark otherwise, or
 * when the icon stops loading.
 */
export function WorkspaceMark({
  name,
  iconUrl,
  size = "default",
  className,
}: {
  name: string;
  iconUrl?: string | null;
  size?: "sm" | "default" | "lg";
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!iconUrl || failed === iconUrl)
    return <LogoMark name={name} size={size} className={className} />;
  return (
    <span
      aria-hidden
      data-slot="workspace-mark"
      className={cn(
        "border-border flex shrink-0 items-center justify-center overflow-hidden rounded-[9px] border bg-white",
        size === "sm" && "size-5 rounded-xs",
        size === "default" && "size-7",
        size === "lg" && "size-10 rounded-[13px]",
        className,
      )}
    >
      <img
        src={iconUrl}
        alt=""
        referrerPolicy="no-referrer"
        draggable={false}
        className="size-full object-contain p-[12%]"
        onError={() => setFailed(iconUrl)}
      />
    </span>
  );
}
