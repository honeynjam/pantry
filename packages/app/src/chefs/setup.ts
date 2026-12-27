import { brand } from "@pantry/backend/brand";
import type { PantryShape } from "@pantry/ui/lib/pantry-avatars";
import {
  claudeCodeSnippet,
  codexSnippet,
  cursorEnvSnippet,
  cursorSnippet,
} from "../screens/settings/mcp-snippets";

/** Everything the app writes for a new chef: what jobs there are, its label and the command that starts it. */

export type Job = {
  id: "dev" | "reviewer" | "marketing" | "custom";
  title: string;
  description: string;
  does: "work" | "review";
  alwaysAsk: string;
  /** Whether its work usually ends in a repo, so it's asked about when you create it. */
  merges: boolean;
};

export const JOBS: readonly Job[] = [
  {
    id: "dev",
    title: "Dev chef",
    description: "Picks up ready issues and gets them built, one branch each.",
    does: "work",
    alwaysAsk: "Pricing, copy, and what's free or paid",
    merges: true,
  },
  {
    id: "reviewer",
    title: "Reviewer",
    description: "Checks what's in review before you do, and sends it back if it isn't right.",
    does: "review",
    alwaysAsk: "",
    merges: false,
  },
  {
    id: "marketing",
    title: "Marketing",
    description: "Drafts posts, pages and reports for you to approve.",
    does: "work",
    alwaysAsk: "Positioning, claims about the product, and anything that names a customer",
    merges: false,
  },
  {
    id: "custom",
    title: "Something else",
    description: "Any other kind of work. You write the brief.",
    does: "work",
    alwaysAsk: "",
    merges: true,
  },
];

const MAX_LABEL = 40;

/**
 * The label that tells a chef an issue is ready for it, made the first time it's needed. Every kind of work has
 * its own, so a marketing chef never takes what was meant for the dev chef next to it.
 */
export function readyLabel(job: Pick<Job, "id" | "title">, title = job.title): string {
  const what = job.id === "dev" ? "chefs" : title.trim().toLowerCase();
  return `Ready for ${what || "chefs"}`.slice(0, MAX_LABEL).trimEnd();
}

/** What a mascot is called when you don't name it yourself. */
export const SHAPE_NAME: Record<PantryShape, string> = {
  toast: "Toast",
  loaf: "Loaf",
  jam: "Jam",
  honey: "Honey",
  egg: "Egg",
  cookie: "Cookie",
  cheese: "Cheese",
  milk: "Milk",
  muffin: "Muffin",
  sack: "Flour",
  bottle: "Bottle",
};

/** "Toast" → "pantry-toast": its own MCP entry, so two chefs on one machine never share a name. */
export function chefServerName(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${brand.name.toLowerCase()}-${slug || "chef"}`;
}

/** The environment variable a chef's token goes in, for clients that read one: PANTRY_TOAST_TOKEN. */
export const chefTokenVar = (name: string) =>
  `${chefServerName(name).toUpperCase().replace(/-/g, "_")}_TOKEN`;

type ChefWork = { name: string; does: "work" | "review" };

/**
 * What the agent is started with. One paragraph on purpose: its rules, limits, briefs and what to do next come
 * from check_in, so they can change without anyone editing this. What must never go wrong is in both.
 */
export function chefPrompt({ name, does }: ChefWork): string {
  const never =
    does === "review"
      ? "Never push, merge, deploy or change the code."
      : "Never push to the main branch, merge, deploy or publish unless check_in says that issue is yours to merge.";
  return `You are ${name}, a chef in ${brand.name}: an agent that works by itself, with nobody reading its replies. Call check_in on the ${chefServerName(name)} MCP server, follow the rules it returns and do what \`next\` says. ${never} If that server is out of reach, stop.`;
}

// ---------------------------------------------------------------------------------------------
// The command that connects a chef and keeps it running
// ---------------------------------------------------------------------------------------------

export const CLIENTS = [
  { id: "claude-code", label: "Claude Code" },
  { id: "codex", label: "Codex" },
  { id: "cursor", label: "Cursor" },
] as const;
export type ClientId = (typeof CLIENTS)[number]["id"];

/** How long a chef sleeps between two check-ins. */
export const WAKE_MINUTES = 30;

/** Safe inside a shell command, whatever is in the chef's name. */
export const shellQuote = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;

/** What a chef may run without anyone there to say yes. Without this an agent stops at its first step. */
export const ALLOWED_COMMANDS = ["git", "npm", "npx", "pnpm", "yarn", "bun"] as const;

function claudeTools({ name, does }: ChefWork): string {
  return [
    `mcp__${chefServerName(name)}`,
    ...(does === "work" ? ["WebSearch"] : []),
    ...ALLOWED_COMMANDS.map((command) => `Bash(${command} *)`),
  ].join(",");
}

/** One turn of the agent, with the permissions it needs to work alone. */
function agentCommand(client: ClientId, chef: ChefWork): string {
  const prompt = shellQuote(chefPrompt(chef));
  switch (client) {
    case "claude-code":
      return `claude -p ${prompt}${chef.does === "work" ? " --permission-mode acceptEdits" : ""} --allowedTools ${shellQuote(claudeTools(chef))}`;
    case "codex":
      // Its sandbox keeps it inside the folder; the network is for pushing a branch and installing packages.
      return `codex exec --sandbox workspace-write -c sandbox_workspace_write.network_access=true ${prompt}`;
    case "cursor":
      return `cursor-agent -p --force --approve-mcps ${prompt}`;
  }
}

/**
 * What to paste, in order. `connect` is needed once per machine; `run` starts it and keeps it going: it waits
 * for a turn to end before it sleeps, so a chef never overlaps with itself. `file` is for clients that take
 * their MCP servers from one.
 */
export function chefCommands(
  client: ClientId,
  chef: ChefWork,
  { url, token }: { url: string; token?: string },
): { file?: { path: string; text: string }; connect: string | null; run: string } {
  const server = chefServerName(chef.name);
  const tokenVar = chefTokenVar(chef.name);
  const env = cursorEnvSnippet(token, tokenVar);
  const loop = [
    "while true; do",
    `  ${agentCommand(client, chef)}`,
    `  sleep ${WAKE_MINUTES * 60}`,
    "done",
  ].join("\n");
  switch (client) {
    case "claude-code":
      return { connect: claudeCodeSnippet(url, token, server), run: loop };
    case "codex":
      return { connect: `${env}\n${codexSnippet(url, server, tokenVar)}`, run: loop };
    case "cursor":
      return {
        file: { path: ".cursor/mcp.json", text: cursorSnippet(url, server, tokenVar) },
        connect: env,
        run: loop,
      };
  }
}
