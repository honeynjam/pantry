import { brand } from "@pantry/backend/brand";

/**
 * Every word on the landing page. The product name, issue key and token prefix come from brand.ts,
 * so a rename stays a one-file change. Headings take no full stop; claims have to match the docs.
 */

const name = brand.name;
export const spaceKey = brand.defaultKey;
export const issueKey = (n: number) => `${spaceKey}-${n}`;
export const brandName = name;

const repo = "https://github.com/honeynjam/pantry";

export const links = {
  repo,
  repoApi: "https://api.github.com/repos/honeynjam/pantry",
  licence: `${repo}/blob/main/LICENSE`,
  notice: `${repo}/blob/main/NOTICE.md`,
  deploy:
    "https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fhoneynjam%2Fpantry&project-name=pantry&repository-name=pantry&root-directory=apps%2Fweb&products=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22convex%22%2C%22productSlug%22%3A%22convex%22%2C%22protocol%22%3A%22storage%22%7D%5D",
  /** The live demo (spec §9f). Hidden until it exists. */
  demo: null as string | null,
};

export const nav = [
  { label: "Agents", href: "/#agents" },
  { label: "Self-hosting", href: "/#self-host" },
  { label: "Docs", href: "/docs" },
  { label: "Changelog", href: "/docs/changelog" },
];

export const hero = {
  title: "The issue tracker you share with your agents",
  lede: "For one to three people who build with AI. Give Claude Code or Cursor an issue key: it reads the brief, moves the issue along and writes up what it did.",
  primary: "Deploy your own",
  primaryShort: "Deploy",
  secondary: "View on GitHub",
  runsOn: "Open source. Runs on your own",
  demo: "Try the live demo",
};

/** For search results and link previews, where the hero's demo isn't there to explain the rest. */
export const description = `${name} is an open source, keyboard-first issue tracker for one to three people who build with AI coding agents. Runs on your own Vercel and Convex.`;

export const worksWith = {
  title: "Works with any agent that speaks MCP",
  list: ["Claude", "Cursor", "Copilot", "Gemini", "Windsurf", "Zed", "Cline", "Warp"] as const,
  names: {
    Claude: "Claude Code",
    Cursor: "Cursor",
    Copilot: "GitHub Copilot",
    Gemini: "Gemini CLI",
    Windsurf: "Windsurf",
    Zed: "Zed",
    Cline: "Cline",
    Warp: "Warp",
  },
};

export const agents = {
  id: "agents",
  title: "Your agents read the brief first",
  lede: `Say “work on ${issueKey(42)}”. Your agent gets the issue, its sub-issues and its comments, then the context doc for that space. You don’t paste anything.`,
  brief: {
    title: "One context doc per space",
    body: "Stack, conventions and what not to touch, in Markdown. Agents are told to read it before they start.",
  },
  record: {
    title: "A record of what changed",
    body: "Agents act as you, so their changes show under your name, tagged “via MCP”. Nothing changes status by itself.",
  },
};

/** The docs' placeholders, so the two read the same. */
const mcpUrl = "https://<your-app>/api/mcp";

export const connect = {
  title: "Connect the agent you already use",
  lede: "Claude Code and Cursor use a token. Claude and ChatGPT open a window where you sign in. Each connection can be switched off without touching the others.",
  /** The count comes from packages/mcp (see sections.tsx), so it can't drift. */
  tools: (count: number) =>
    `${count} tools cover issues, projects and spaces. Deleting a space, inviting people and creating tokens stay in the app.`,
  toolsLink: "See every tool",
  configs: [
    {
      id: "claude",
      label: "Claude Code",
      where: "Terminal",
      code: `claude mcp add --transport http pantry \\\n  ${mcpUrl} \\\n  --header "Authorization: Bearer <token>"`,
      then: `Put in your own address and token, then say “work on ${issueKey(1)}”.`,
    },
    {
      id: "cursor",
      label: "Cursor",
      where: "~/.cursor/mcp.json",
      code: `{\n  "mcpServers": {\n    "pantry": {\n      "url": "${mcpUrl}",\n      "headers": {\n        "Authorization": "Bearer \${env:PANTRY_TOKEN}"\n      }\n    }\n  }\n}`,
      then: `Set PANTRY_TOKEN to your token where Cursor starts, then say “work on ${issueKey(1)}”.`,
    },
    {
      id: "connector",
      label: "Claude and ChatGPT",
      where: "Connector URL",
      code: mcpUrl,
      then: `Add a custom connector with this URL, sign in and press Allow. Then say “work on ${issueKey(1)}”.`,
    },
  ],
};

export const spaces = {
  title: "A space for every product and client",
  lede: "Each space has its own issue key, issues and context doc. Work in a list or on a board, and see every change as it happens.",
};

export const keyboard = {
  title: "Keep your hands on the keyboard",
  lede: "Type a few letters of an issue, a project or an action and press Enter. Most other things take one key.",
  /** Ids from the app's shortcut registry; the keys are read from there. */
  shortcuts: [
    { id: "palette", label: "Find anything" },
    { id: "newIssue", label: "New issue" },
    { id: "status", label: "Change status" },
    { id: "assignee", label: "Change assignee" },
    { id: "goMyIssues", label: "Go to My issues" },
    { id: "help", label: "See every shortcut" },
  ] as const,
};

export const selfHost = {
  id: "self-host",
  title: "Your own copy in about five minutes",
  lede: `There’s no hosted plan. ${name} runs on your Vercel and Convex accounts, so your issues live in your own database.`,
  steps: [
    {
      title: "Click Deploy",
      body: "Vercel copies the repo into your GitHub account and builds it.",
    },
    {
      title: "Connect Convex",
      body: "One click adds the database. The secrets are generated for you.",
    },
    {
      title: "Open your URL",
      body: "The first account is the owner. Everyone else joins with an invite link you send.",
    },
  ],
  guide: "Read the setup guide",
};

export const leftOut = {
  title: "What we left out",
  lede: `${name} started from Linear. We took out what a small team never opens, and it isn’t on the roadmap.`,
  items: [
    "Teams and sub-teams",
    "Triage inboxes",
    "Story points",
    "Insights dashboards",
    "Initiatives",
    "Guest permissions",
    "Time tracking",
    "SAML and audit logs",
  ],
};

export type Question = {
  question: string;
  answer: string;
  link?: { label: string; href: string };
};

export const faq = {
  title: "Questions",
  items: [
    {
      question: "What does it cost?",
      answer: `${name} is free. You run it on your own accounts, and Vercel and Convex both have free plans for personal use. Vercel’s free plan is for non-commercial use only, so paid work needs Vercel Pro.`,
      link: { label: "Deploy your own", href: "/docs/deploy" },
    },
    {
      question: "What can an agent do in my workspace?",
      answer:
        "What a member can, with a few exceptions. It can’t archive or delete spaces, delete comments or labels, add or remove statuses, manage people or create tokens. To delete an issue it has to repeat the issue’s key, and it’s told to ask you first.",
      link: { label: "Connect an agent", href: "/docs/agents" },
    },
    {
      question: "Can I bring my issues with me?",
      answer:
        "Yes. Import a CSV from Linear, Asana, Shortcut, Jira or a spreadsheet and check the result before anything is written. Asana, Shortcut and Jira imports are in beta. You can export everything as JSON, or your issues as CSV, at any time.",
      link: { label: "Import and export", href: "/docs/import-export" },
    },
    {
      question: "How do I get updates?",
      answer:
        "Each release arrives as a pull request in your repo. Merge it and Vercel deploys it. You can also turn on automatic updates.",
      link: { label: "Updating", href: "/docs/updating" },
    },
    {
      question: "How many people is it for?",
      answer:
        "One to three. There’s no limit on members, but everyone sees everything in the workspace and there are no guest permissions.",
    },
    {
      question: "Is there a Mac app?",
      answer: `Not yet. One is planned, with a global shortcut for new issues. For now ${name} runs in your browser.`,
    },
    {
      question: "Which licence does it use?",
      answer:
        "MIT, apart from a few design files that come from Arc UI Pro and keep their own licence. The notice lists them.",
      link: { label: "Read the notice", href: links.notice },
    },
  ] satisfies Question[],
};

export const finalCta = {
  title: `Start at ${issueKey(1)}`,
  lede: `Deploy your own ${name} and give your agent its first issue.`,
};

export const footer = {
  tagline: "The issue tracker you share with your agents.",
  columns: [
    {
      title: "Product",
      links: [
        { label: "Agents", href: "/#agents" },
        { label: "Self-hosting", href: "/#self-host" },
        { label: "MCP tools", href: "/docs/mcp-tools" },
        { label: "Shortcuts", href: "/docs/keyboard-shortcuts" },
      ],
    },
    {
      title: "Open source",
      links: [
        { label: "GitHub", href: repo },
        { label: "Setup guide", href: "/docs/deploy" },
        { label: "Changelog", href: "/docs/changelog" },
        { label: "Licence", href: links.licence },
      ],
    },
  ],
  legal: "Not affiliated with the products shown.",
};
