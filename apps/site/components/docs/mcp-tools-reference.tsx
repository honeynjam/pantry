import { Badge } from "@pantry/ui/components/badge";
import type { TocItem } from "@/lib/docs/markdown";
import { toolDocs, TOOL_GROUPS, type ToolDoc } from "@/lib/docs/mcp";
import { slugId } from "@/lib/docs/slug";

export function mcpToolsToc(): TocItem[] {
  return TOOL_GROUPS.flatMap((group) => [
    { id: slugId(group.title), text: group.title, depth: 2 as const },
    ...group.tools.map((name) => ({ id: name, text: name, depth: 3 as const })),
  ]);
}

/** Every MCP tool, grouped, from packages/mcp's own definitions. */
export function McpToolsReference() {
  const docs = new Map(toolDocs().map((doc) => [doc.name, doc]));
  return (
    <div className="docs-prose">
      <p>
        These are the tools your agent sees, with the same names, descriptions and parameters. Every
        call acts as the token&apos;s owner, inside their workspace only. Issue keys look like{" "}
        <code>PAN-42</code>; spaces are given by key, and statuses, labels, projects and people by
        name (case-insensitive).
      </p>
      {TOOL_GROUPS.map((group) => (
        <section key={group.title}>
          <h2 id={slugId(group.title)}>
            <a href={`#${slugId(group.title)}`} className="heading-anchor">
              {group.title}
            </a>
          </h2>
          <p>{group.body}</p>
          {group.tools.map((name) => {
            const doc = docs.get(name);
            return doc ? <Tool key={name} doc={doc} /> : null;
          })}
        </section>
      ))}
    </div>
  );
}

function Tool({ doc }: { doc: ToolDoc }) {
  return (
    <div className="pt-6">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <h3 id={doc.name} className="mt-0! font-mono text-[0.9375rem]! tracking-normal!">
          <a href={`#${doc.name}`} className="heading-anchor">
            {doc.name}
          </a>
        </h3>
        {!doc.readOnly && !doc.destructive && <Badge>Changes data</Badge>}
        {doc.destructive && <Badge variant="destructive">Can&apos;t be undone</Badge>}
      </div>
      <p className="mt-2 text-base">{withCode(doc.description)}</p>
      {doc.params.length > 0 && (
        <dl className="mt-4">
          {doc.params.map((param) => (
            <div key={param.name} className="border-border-subtle border-t py-3.5">
              <dt className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="text-foreground font-mono text-sm font-medium">{param.name}</span>
                <span className="text-muted-foreground font-mono text-xs wrap-anywhere">
                  {param.type}
                </span>
                {param.required && <Badge variant="outline">Required</Badge>}
              </dt>
              <dd className="text-text-secondary mt-1 text-sm leading-relaxed">
                {withCode(param.description)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** Tool descriptions mark names with `backticks`: show those as code. */
function withCode(text: string) {
  return text
    .split("`")
    .map((part, index) => (index % 2 === 1 ? <code key={index}>{part}</code> : part));
}
