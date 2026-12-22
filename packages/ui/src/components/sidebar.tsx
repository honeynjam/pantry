"use client";

import * as React from "react";
import { useRender } from "@base-ui/react/use-render";
import { ChevronDownIcon, MenuIcon, PanelLeftIcon } from "lucide-react";
import { Button } from "@pantry/ui/components/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@pantry/ui/components/tooltip";
import { AnimatePresence, motion, spring, usePrefersReducedMotion } from "@pantry/ui/lib/motion";
import { cn } from "@pantry/ui/lib/utils";
import arc from "../arc/screen-shell.module.css";

/*
 * Adapted from Arc Pro (https://uiarc.dev), screen shell. (c) Elia Kuratli, used under the Arc Pro license; the
 * parts that come from it aren't covered by this repository's MIT license: see ../arc/README.md.
 *
 * The app shell: Arc's screen shell (../arc/screen-shell.module.css) as parts we compose ourselves, so rows can be real
 * links with right-click menus and nested projects. The stylesheet is Arc's; the behaviour is here.
 *
 * Wide: the sidebar is 248px and folds to a 56px rail. The icons sit 20px from the edge in both states, so
 * folding never moves them. Below 900px (of the shell, not the window) it becomes a sheet.
 */

// The widths Arc's stylesheet switches at.
const SHEET_BELOW = 900;
const PHONE_BELOW = 600;

type SidebarContextProps = {
  /** Unfolded (wide layouts). */
  open: boolean;
  /** The shell is narrow: the sidebar is a sheet. */
  isSheet: boolean;
  sheetOpen: boolean;
  setSheetOpen: (open: boolean) => void;
  /** Folds or unfolds the sidebar; opens or closes the sheet when narrow. */
  toggleSidebar: () => void;
};

const SidebarContext = React.createContext<SidebarContextProps | null>(null);

function useSidebar() {
  const context = React.useContext(SidebarContext);
  if (!context) {
    throw new Error("useSidebar must be used within a SidebarProvider.");
  }
  return context;
}

/** The shell's frame. Persisting `open` is the app's job, through `onOpenChange`. */
function SidebarProvider({
  defaultOpen = true,
  open: openProp,
  onOpenChange,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const root = React.useRef<HTMLDivElement>(null);
  const [size, setSize] = React.useState<"phone" | "compact" | "wide">("wide");
  const isSheet = size !== "wide";
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [ownOpen, setOwnOpen] = React.useState(defaultOpen);
  const open = openProp ?? ownOpen;

  React.useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      setSize(width < PHONE_BELOW ? "phone" : width < SHEET_BELOW ? "compact" : "wide");
      if (width >= SHEET_BELOW) setSheetOpen(false);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const toggleSidebar = React.useCallback(() => {
    if (isSheet) return setSheetOpen((value) => !value);
    setOwnOpen(!open);
    onOpenChange?.(!open);
  }, [isSheet, open, onOpenChange]);

  React.useEffect(() => {
    if (!sheetOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) setSheetOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [sheetOpen]);

  const value = React.useMemo<SidebarContextProps>(
    () => ({ open, isSheet, sheetOpen, setSheetOpen, toggleSidebar }),
    [open, isSheet, sheetOpen, toggleSidebar],
  );

  return (
    <SidebarContext.Provider value={value}>
      <div
        ref={root}
        data-slot="sidebar-wrapper"
        data-variant="inset"
        data-size={isSheet ? size : undefined}
        data-collapsed={!open && !isSheet ? "" : undefined}
        data-sheet={isSheet && sheetOpen ? "" : undefined}
        className={cn("group/shell", arc.root, className)}
        {...props}
      >
        <div className={arc.frame}>{children}</div>
        <div
          aria-hidden
          className={arc.scrim}
          data-for="sidebar"
          onClick={() => setSheetOpen(false)}
        />
      </div>
    </SidebarContext.Provider>
  );
}

/** The sidebar itself. As a closed sheet it's hidden from everyone (visibility), so nothing in it takes focus. */
function Sidebar({ className, style, ...props }: React.ComponentProps<"aside">) {
  const { open, isSheet, sheetOpen } = useSidebar();
  const ref = React.useRef<HTMLElement>(null);
  const returnTo = React.useRef<Element | null>(null);

  // The sheet takes focus when it opens and gives it back when it closes.
  React.useEffect(() => {
    if (!isSheet) return;
    if (sheetOpen) {
      returnTo.current = document.activeElement;
      ref.current?.focus({ preventScroll: true });
    } else if (returnTo.current instanceof HTMLElement) {
      returnTo.current.focus({ preventScroll: true });
      returnTo.current = null;
    }
  }, [isSheet, sheetOpen]);

  return (
    <aside
      ref={ref}
      data-slot="sidebar"
      aria-label="Sidebar"
      tabIndex={-1}
      className={cn(
        arc.sidebar,
        "outline-none",
        !isSheet &&
          "transition-[width] duration-(--spring-smooth-duration) ease-(--ease-spring-smooth) in-[.reduce-motion]:transition-none motion-reduce:transition-none",
        className,
      )}
      style={{ width: open ? 248 : 56, ...style }}
      {...props}
    />
  );
}

/**
 * The top row: the workspace's mark and name (with a menu, through `render`), and the button that folds the
 * sidebar. In the rail only the mark is left, and clicking it unfolds.
 */
function SidebarWorkspace({
  mark,
  name,
  render,
  className,
}: {
  mark: React.ReactNode;
  name: string;
  /** What the row becomes when unfolded, such as a menu trigger. Without it the row is plain text. */
  render?: React.ReactElement;
  className?: string;
}) {
  const { open, isSheet, toggleSidebar, setSheetOpen } = useSidebar();
  const rail = !open && !isSheet;
  const top = React.useRef<HTMLDivElement>(null);
  const toggledHere = React.useRef(false);
  // The button that was pressed goes away with the fold: focus moves to the one that undoes it.
  React.useEffect(() => {
    if (!toggledHere.current) return;
    toggledHere.current = false;
    const next = rail ? top.current?.firstElementChild : top.current?.lastElementChild;
    if (next instanceof HTMLElement) next.focus({ preventScroll: true });
  }, [rail]);
  const toggle = () => {
    toggledHere.current = true;
    toggleSidebar();
  };
  const content = (
    <>
      <span className={arc.workspaceMark}>
        <span className={arc.workspaceLogo}>{mark}</span>
        {rail && <PanelLeftIcon className={cn(arc.railExpand, "size-4 self-center")} aria-hidden />}
      </span>
      <span className={arc.workspaceName}>{name}</span>
      {render && !rail && (
        <ChevronDownIcon className={cn(arc.workspaceChevron, "-ml-1 size-4")} aria-hidden />
      )}
    </>
  );
  const rowClass = cn(arc.workspace, "cursor-default", className);
  const row = useRender({
    defaultTagName: "div",
    render: rail ? (
      <button type="button" aria-label="Unfold the sidebar" onClick={toggle} />
    ) : (
      render
    ),
    props: { className: rowClass, children: content },
  });
  return (
    <div ref={top} className={arc.top} data-slot="sidebar-workspace">
      {row}
      <Button
        variant="ghost"
        size="icon"
        className={cn(arc.topToggle, "text-text-secondary")}
        aria-label={isSheet ? "Close the sidebar" : "Fold the sidebar"}
        aria-keyshortcuts="["
        title={isSheet ? undefined : "Fold the sidebar ( [ )"}
        tabIndex={rail ? -1 : undefined}
        onClick={() => (isSheet ? setSheetOpen(false) : toggle())}
      >
        <PanelLeftIcon />
      </Button>
    </div>
  );
}

/** The part that scrolls: a soft fade marks whichever edge cuts content off. */
function SidebarContent({ className, children, ...props }: React.ComponentProps<"div">) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => {
      const { scrollTop, scrollHeight, clientHeight } = element;
      element.toggleAttribute("data-fade-top", scrollTop > 2);
      element.toggleAttribute("data-fade-bottom", scrollTop + clientHeight < scrollHeight - 2);
    };
    update();
    element.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => {
      element.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);
  return (
    <div
      ref={ref}
      data-slot="sidebar-content"
      className={cn(arc.sidebarScroll, className)}
      {...props}
    >
      <div className={arc.sidebarScrollInner}>{children}</div>
    </div>
  );
}

/** A list of rows. */
function SidebarNav({ className, ...props }: React.ComponentProps<"ul">) {
  return <ul data-slot="sidebar-nav" className={cn(arc.nav, className)} {...props} />;
}

/** Below the scrolling part: settings and the account. */
function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-footer" className={cn(arc.bottom, className)} {...props} />;
}

/** Wraps a control with its name as a tooltip, only while the sidebar is a rail. */
function RailTooltip({ label, children }: { label: string; children: React.ReactElement }) {
  const { open, isSheet } = useSidebar();
  return (
    <Tooltip disabled={open || isSheet}>
      <TooltipTrigger render={children} />
      <TooltipContent side="right" sideOffset={8}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * One 32px row: icon, label, and a quiet count or shortcut on the right. `render` makes it a link; without it
 * it's a button. The open page (`active`) has a soft blue fill and blue ink.
 */
function SidebarItem({
  render,
  icon,
  label,
  meta,
  active = false,
  action,
  className,
  itemClassName,
  onClick,
  children,
  "aria-keyshortcuts": keyShortcuts,
  ...props
}: Omit<React.ComponentProps<"li">, "onClick"> & {
  render?: React.ReactElement;
  icon?: React.ReactNode;
  label: string;
  meta?: React.ReactNode;
  active?: boolean;
  /** A second control on top of the row's right edge, such as a disclosure. */
  action?: React.ReactNode;
  /** What sits under the row, such as a SidebarSubNav. */
  children?: React.ReactNode;
  itemClassName?: string;
  onClick?: React.MouseEventHandler;
}) {
  const row = useRender({
    defaultTagName: "button",
    render,
    props: {
      onClick,
      className: cn(
        arc.item,
        // Only this row, not the rows nested under it.
        "cursor-default [li[data-menu-open]>div>&]:bg-(--ss-hover)",
        itemClassName,
      ),
      "aria-current": active ? "page" : undefined,
      "aria-keyshortcuts": keyShortcuts,
      children: (
        <>
          <span aria-hidden className={cn(arc.itemMarker, arc.itemIcon, "[&>svg]:size-4")}>
            {icon}
          </span>
          <span className={arc.itemLabel}>{label}</span>
          {meta !== undefined && meta !== null && (
            <span className={cn(arc.itemCount, action && "mr-4")}>{meta}</span>
          )}
        </>
      ),
    },
  });
  return (
    <li data-slot="sidebar-item" className={cn("min-w-0", className)} {...props}>
      <div className="relative">
        <RailTooltip label={label}>{row}</RailTooltip>
        {action}
      </div>
      {children}
    </li>
  );
}

/** The disclosure on a row with children (a space's projects). Gone in the rail. */
function SidebarItemToggle({
  expanded,
  className,
  ...props
}: React.ComponentProps<"button"> & { expanded: boolean }) {
  return (
    <button
      type="button"
      data-slot="sidebar-item-toggle"
      aria-expanded={expanded}
      className={cn(
        "text-muted-foreground hover:text-foreground hover:bg-accent absolute top-1/2 right-1.5 z-2 flex size-5 -translate-y-1/2 cursor-default items-center justify-center rounded-xs group-data-collapsed/shell:hidden after:absolute after:-inset-1.5",
        className,
      )}
      {...props}
    >
      <ChevronDownIcon
        aria-hidden
        className={cn(
          "size-3.5 transition-transform duration-(--duration-fast) ease-(--ease-out) in-[.reduce-motion]:transition-none motion-reduce:transition-none",
          !expanded && "-rotate-90",
        )}
      />
    </button>
  );
}

/** Rows under a row. They open and close by height; reduced motion swaps them in place. Hidden in the rail. */
function SidebarSubNav({
  open,
  children,
  ...props
}: React.ComponentProps<"ul"> & { open: boolean }) {
  const sidebar = useSidebar();
  const reduceMotion = usePrefersReducedMotion();
  const shown = open && (sidebar.open || sidebar.isSheet);
  return (
    <AnimatePresence initial={false}>
      {shown && (
        <motion.div
          initial={reduceMotion ? false : { height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
          transition={reduceMotion ? { duration: 0 } : spring.smooth}
          className="overflow-hidden"
        >
          <ul className={cn(arc.nav, "pt-px pl-5")} {...props}>
            {children}
          </ul>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** A titled group of rows with an optional action beside the heading. The heading folds the group. */
function SidebarSection({
  label,
  action,
  defaultExpanded = true,
  onExpandedChange,
  children,
  className,
}: {
  label: string;
  action?: React.ReactNode;
  defaultExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const [expanded, setExpanded] = React.useState(defaultExpanded);
  const { open, isSheet } = useSidebar();
  const reduceMotion = usePrefersReducedMotion();
  const rail = !open && !isSheet;
  const id = React.useId();
  return (
    <section data-slot="sidebar-section" className={cn("mt-2 min-w-0", className)}>
      <div
        className={cn(
          arc.sectionHead,
          "transition-opacity duration-(--duration-fast)",
          rail && "invisible opacity-0",
        )}
      >
        <button
          type="button"
          className={cn(arc.sectionToggle, "cursor-default")}
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => {
            setExpanded(!expanded);
            onExpandedChange?.(!expanded);
          }}
        >
          <span className={arc.sectionText}>{label}</span>
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "size-3.5 transition-transform duration-(--duration-fast) in-[.reduce-motion]:transition-none motion-reduce:transition-none",
              !expanded && "-rotate-90",
            )}
          />
        </button>
        {action}
      </div>
      <AnimatePresence initial={false}>
        {(expanded || rail) && (
          <motion.div
            id={id}
            initial={reduceMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={reduceMotion ? { duration: 0 } : spring.smooth}
            className="overflow-hidden"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/** The small + beside a section's heading. */
function SidebarSectionAction({ className, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      className={cn("mr-1 mb-px ml-auto size-6 min-h-6", className)}
      {...props}
    />
  );
}

/** The account row: 28px avatar, name, a quiet second line. Pass a menu trigger as `render`. */
function SidebarAccount({
  render,
  avatar,
  name,
  detail,
  icon,
}: {
  render?: React.ReactElement;
  avatar: React.ReactNode;
  name: string;
  detail?: string;
  icon?: React.ReactNode;
}) {
  const row = useRender({
    defaultTagName: "button",
    render,
    props: {
      "aria-label": detail ? `${name}, ${detail}` : name,
      className: cn(arc.account, "cursor-default data-popup-open:bg-(--ss-active)"),
      children: (
        <>
          {avatar}
          <span className={arc.accountText}>
            <span className={arc.accountName}>{name}</span>
            {detail && <span className={arc.accountDetail}>{detail}</span>}
          </span>
          {icon && <span className={cn(arc.accountChevron, "[&>svg]:size-4")}>{icon}</span>}
        </>
      ),
    },
  });
  return <RailTooltip label={name}>{row}</RailTooltip>;
}

/** The raised page beside the sidebar. Out of reach while the sheet covers it. */
function SidebarInset({ className, children, ...props }: React.ComponentProps<"main">) {
  const { isSheet, sheetOpen } = useSidebar();
  return (
    // isolate: sticky headers and pickers in the page never rise above the sheet.
    <div className={cn(arc.body, "isolate")} inert={isSheet && sheetOpen}>
      <main data-slot="sidebar-inset" className={cn(arc.main, className)} {...props}>
        {children}
      </main>
    </div>
  );
}

/** Opens the sidebar's sheet. Only there while the shell is narrow. */
function SidebarTrigger({ className, ...props }: React.ComponentProps<typeof Button>) {
  const { isSheet, sheetOpen, toggleSidebar } = useSidebar();
  if (!isSheet) return null;
  return (
    <Button
      data-slot="sidebar-trigger"
      variant="ghost"
      size="icon"
      aria-label="Open the sidebar"
      aria-expanded={sheetOpen}
      className={cn("-ml-1.5", className)}
      onClick={toggleSidebar}
      {...props}
    >
      <MenuIcon />
    </Button>
  );
}

export {
  RailTooltip,
  Sidebar,
  SidebarAccount,
  SidebarContent,
  SidebarFooter,
  SidebarInset,
  SidebarItem,
  SidebarItemToggle,
  SidebarNav,
  SidebarProvider,
  SidebarSection,
  SidebarSectionAction,
  SidebarSubNav,
  SidebarTrigger,
  SidebarWorkspace,
  useSidebar,
};
