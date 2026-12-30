import { brand } from "@pantry/backend/brand";
import type { PantryShape } from "@pantry/ui/lib/pantry-avatars";
import {
  claudeCodeSnippet,
  codexSnippet,
  cursorSnippet,
  mcpUrl,
  TOKEN_PLACEHOLDER,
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
  return `You are ${name}, a chef in ${brand.name}: an agent that works by itself, with nobody reading its replies. Call check_in on the ${chefServerName(name)} MCP server, follow the rules it returns and do what \`next\` says. When that's an issue to claim, claim_issue returns all of it and the space's context doc: after those two calls you can start. ${never} If that server is out of reach, stop.`;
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

/** Where a chef's loop asks whether there's work (apps/web/app/api/chef/work). */
const workUrl = (origin: string) => `${origin.replace(/\/+$/, "")}/api/chef/work`;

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

/** Where a chef's token is kept on the computer it runs on, so starting it again needs no secret from here. */
export function tokenFile(name: string, origin: string): string {
  const host = new URL(origin).host.replace(/[^a-zA-Z0-9.-]+/g, "-");
  return `~/.${brand.name.toLowerCase()}/${host}-${chefServerName(name)}`;
}

/**
 * What to paste, in order. `connect` is needed once per computer, with the token; `run` starts the chef and
 * keeps it going: the agent takes a turn, and only takes another once Pantry says there's work. Asking is a
 * plain request, so waiting uses no quota, and a chef never overlaps with itself. `again` is
 * `run` with the token read from where `connect` left it. `file` is for clients that take their MCP servers
 * from one.
 */
export function chefCommands(
  client: ClientId,
  chef: ChefWork,
  { origin, token, renewed = false }: { origin: string; token?: string; renewed?: boolean },
): { file?: { path: string; text: string }; connect: string; run: string; again: string } {
  const server = chefServerName(chef.name);
  const tokenVar = chefTokenVar(chef.name);
  const url = mcpUrl(origin);
  const saved = tokenFile(chef.name, origin);
  // Codex and Cursor read the variable themselves. Claude Code doesn't, so its agent needn't see it.
  const set = client === "claude-code" ? "" : "export ";
  const add =
    client === "claude-code"
      ? [
          // It refuses a name it already has, and would keep using the token that was replaced.
          ...(renewed ? [`claude mcp remove ${server}`] : []),
          claudeCodeSnippet(url, `$${tokenVar}`, server),
        ]
      : client === "codex"
        ? [codexSnippet(url, server, tokenVar)]
        : [];
  const run = [
    "while true; do",
    `  ${agentCommand(client, chef)}`,
    // The answer is "work" or how long to sleep. No answer (offline): a minute. Anything else: a while.
    `  until NEXT=$(curl -sm 30 -X POST -H "Authorization: Bearer $${tokenVar}" ${workUrl(origin)}); [ "$NEXT" = work ]; do sleep "\${NEXT:-60}" || sleep 900; done`,
    "done",
  ].join("\n");
  return {
    ...(client === "cursor"
      ? { file: { path: ".cursor/mcp.json", text: cursorSnippet(url, server, tokenVar) } }
      : {}),
    connect: [
      `${set}${tokenVar}=${token ?? TOKEN_PLACEHOLDER}`,
      `(umask 077; mkdir -p ${saved.slice(0, saved.lastIndexOf("/"))}; echo "$${tokenVar}" > ${saved})`,
      ...add,
    ].join("\n"),
    run,
    again: `${set}${tokenVar}=$(cat ${saved})\n\n${run}`,
  };
}

// ---------------------------------------------------------------------------------------------
// Where it runs, and what helps to keep it running
// ---------------------------------------------------------------------------------------------

export type Place = "terminal" | "schedule";

export type Tip = {
  title: string;
  /** Words between backticks are shown as code. */
  text: string;
  /** Something to copy. */
  command?: string;
};

/** What each client may do without anyone there to say yes. */
export function permissions(client: ClientId, does: ChefWork["does"]): string {
  if (client === "codex")
    return "Codex may change files in that folder and use the network without asking.";
  if (client === "cursor") return "Cursor runs any command without asking (`--force`).";
  const commands = `${ALLOWED_COMMANDS.slice(0, -1).join(", ")} or ${ALLOWED_COMMANDS.at(-1)}`;
  return `It may ${does === "review" ? "" : "edit files and "}run ${commands} without asking. If your project needs more, add it to \`--allowedTools\`, like \`Bash(cargo *)\`.`;
}

/** What people find out after a day of running a chef, said before they start. */
export function setupTips(
  place: Place,
  client: ClientId,
  { name }: Pick<ChefWork, "name">,
  origin: string,
): Tip[] {
  const server = chefServerName(name);
  if (place === "schedule")
    return [
      {
        title: "Not too often",
        text: `Every start uses some of your quota, also when there's nothing to do. Every minute is 1,440 starts a day; once an hour is plenty. At less than once a day, Needs you may say ${name} has stopped.`,
      },
      {
        title: "Use a fresh session each time",
        text: `${name} gets everything it needs from Pantry, so it never has to carry on an old conversation.`,
      },
      {
        title: "Let it use Pantry without asking",
        text: `Allow the \`${server}\` MCP server in your agent app, or ${name} stops at its first step.${
          client === "claude-code"
            ? ""
            : ` It needs its token as \`${chefTokenVar(name)}\`, which is saved in \`${tokenFile(name, origin)}\`.`
        }`,
      },
      {
        title: "Run it in one place",
        text: `If ${name} runs in a terminal too, stop it there first with Ctrl+C.`,
      },
    ];
  // The first two come before pasting the command, so they come first here too.
  return [
    {
      title: "Close the window, keep it running",
      text: `${name} stops when its terminal closes, unless it's in tmux (\`brew install tmux\` on a Mac). Start tmux, paste the command in there, then press Ctrl+B and D to leave it running. \`tmux attach -t ${server}\` brings it back.`,
      command: `tmux new -s ${server}`,
    },
    ...(client === "claude-code"
      ? [
          {
            title: "Stay signed in",
            text: `Claude Code's normal login runs out, and then ${name} can't work. This makes a token that lasts a year. Set it in the same terminal before you start ${name}: \`export CLAUDE_CODE_OAUTH_TOKEN=…\``,
            command: "claude setup-token",
          },
        ]
      : []),
    {
      title: "Keep the computer awake",
      text: "On a Mac, leave this running in another tab. A closed lid can still put it to sleep. For day and night, use a computer that's always on.",
      command: "caffeinate -i",
    },
    {
      title: "One tab for each chef",
      text: "Every chef has its own command. Several can run side by side on one computer.",
    },
  ];
}
