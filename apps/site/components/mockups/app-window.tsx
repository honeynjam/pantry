import * as React from "react";
import { ChevronDown, CircleUser, Columns3, House, List, Plus, Search } from "lucide-react";
import { AvatarStack } from "@pantry/ui/components/avatar-stack";
import { Kbd } from "@pantry/ui/components/kbd";
import { LogoMark } from "@pantry/ui/components/logo-mark";
import { SpaceTile } from "@pantry/ui/components/space-tile";
import { cn } from "@pantry/ui/lib/utils";
import { brandName, spaceKey } from "@/lib/content";
import { BRAND_AVATAR } from "@/lib/brand-avatar";
import { people } from "./mock-data";

/** Pictures of the product: assistive tech gets one description, not the contents. */
export function Mockup({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div role="img" aria-label={label} className={cn("select-none", className)}>
      <div aria-hidden inert className="pointer-events-none">
        {children}
      </div>
    </div>
  );
}

/** The app's frame: the sidebar on the canvas, the page raised next to it. */
export function AppWindow({
  view,
  children,
  className,
}: {
  view: "list" | "board";
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("window-frame flex overflow-hidden p-1.5 sm:p-2", className)}>
      <aside className="flex w-52 shrink-0 flex-col gap-0.5 pt-2 pr-2 text-sm max-lg:hidden">
        <div className="mb-3 flex items-center gap-2 px-2">
          <LogoMark name="Northwind" size="sm" />
          <span className="font-medium">Northwind</span>
          <ChevronDown className="text-muted-foreground size-3.5" />
        </div>
        <span className="bg-primary text-primary-foreground mb-2 flex h-8 items-center justify-center gap-1.5 rounded-sm font-medium">
          <Plus className="size-4" />
          New issue
        </span>
        <NavItem icon={<Search />} label="Search">
          <Kbd>⌘K</Kbd>
        </NavItem>
        <NavItem icon={<House />} label="Home" />
        <NavItem icon={<CircleUser />} label="My issues">
          4
        </NavItem>
        <NavGroup label="Products" />
        <NavItem
          icon={<SpaceTile name={brandName} color={BRAND_AVATAR.color} size="sm" />}
          label={brandName}
          active
        >
          {spaceKey}
        </NavItem>
        <NavItem icon={<SpaceTile name="Website" color="violet" size="sm" />} label="Website">
          WEB
        </NavItem>
        <NavGroup label="Clients" />
        <NavItem
          icon={<SpaceTile name="Fern Studio" color="orange" size="sm" />}
          label="Fern Studio"
        >
          FERN
        </NavItem>
      </aside>

      <div className="bg-page border-border-subtle flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border">
        <div className="flex h-14 shrink-0 items-center gap-2 px-4 sm:px-5">
          <SpaceTile name={brandName} color={BRAND_AVATAR.color} size="sm" />
          <span className="text-xl font-medium tracking-tight">{brandName}</span>
          <span className="text-muted-foreground text-xs">{spaceKey}</span>
          <div className="ml-auto flex items-center gap-3">
            <AvatarStack people={Object.values(people)} className="max-sm:hidden" />
            <div className="border-border bg-surface-muted flex h-8 items-center rounded-[13px] border p-0.5 text-sm">
              <ViewTab icon={<List />} label="List" active={view === "list"} />
              <ViewTab icon={<Columns3 />} label="Board" active={view === "board"} />
            </div>
          </div>
        </div>
        <div className="relative min-h-0 flex-1 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}

function ViewTab({
  icon,
  label,
  active,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
}) {
  return (
    <span
      className={cn(
        "flex h-full items-center gap-1.5 rounded-sm border border-transparent px-2.5 font-medium [&_svg]:size-3.5",
        active ? "border-border bg-surface text-link" : "text-text-secondary",
      )}
    >
      {icon}
      {label}
    </span>
  );
}

function NavGroup({ label }: { label: string }) {
  return <span className="text-muted-foreground mt-3 mb-1 px-3 text-xs">{label}</span>;
}

function NavItem({
  icon,
  label,
  active,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  /** The key or count on the right. */
  children?: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "text-text-secondary flex h-8 items-center gap-2.5 rounded-sm px-3 [&>svg:not([data-slot])]:size-4",
        active && "bg-selected text-link font-medium",
      )}
    >
      {icon}
      <span className="truncate">{label}</span>
      {children && (
        <span className={cn("tabular ml-auto text-xs", !active && "text-muted-foreground")}>
          {children}
        </span>
      )}
    </span>
  );
}
