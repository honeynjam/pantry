import {
  ArrowDownUp,
  BookOpen,
  Boxes,
  CircleDot,
  FileText,
  History,
  Keyboard,
  LifeBuoy,
  Plug,
  RefreshCw,
  Rocket,
  SquareTerminal,
  UserPlus,
  Wrench,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  "": BookOpen,
  deploy: Rocket,
  onboarding: UserPlus,
  updating: RefreshCw,
  troubleshooting: LifeBuoy,
  spaces: Boxes,
  issues: CircleDot,
  "import-export": ArrowDownUp,
  "keyboard-shortcuts": Keyboard,
  agents: Plug,
  "context-docs": FileText,
  "mcp-tools": Wrench,
  development: SquareTerminal,
  changelog: History,
};

/** Each docs page's icon in the sidebar and search. A new page without one gets the plain document. */
export function PageIcon({ slug, className }: { slug: string; className?: string }) {
  const Icon = ICONS[slug] ?? FileText;
  return <Icon className={className} aria-hidden />;
}
