import { helpSections } from "@pantry/app/shortcuts";
import type { TocItem } from "@/lib/docs/markdown";
import { slugId } from "@/lib/docs/slug";
import { Keys } from "@/components/keys";

export function shortcutsToc(): TocItem[] {
  return helpSections().map((section) => ({
    id: slugId(section.group),
    text: section.group,
    depth: 2 as const,
  }));
}

/** The same list the app's `?` help shows, read from its shortcut registry. */
export function ShortcutsReference() {
  return (
    <div className="docs-prose">
      <p>
        Press <code>?</code> anywhere in the app to see this list. Shortcuts are shown with Mac
        keys; on Windows and Linux, ⌘ is Ctrl. Single-letter shortcuts don&apos;t fire while
        you&apos;re typing.
      </p>
      {helpSections().map((section) => (
        <section key={section.group}>
          <h2 id={slugId(section.group)}>
            <a href={`#${slugId(section.group)}`} className="heading-anchor">
              {section.group}
            </a>
          </h2>
          {section.where && <p>{section.where}.</p>}
          <dl className="mt-3">
            {section.rows.map((row) => (
              <div
                key={row.id}
                className="border-border-subtle flex min-h-11 items-center justify-between gap-6 border-t py-2"
              >
                <dt className="text-foreground text-base">
                  {row.label}
                  {row.where && (
                    <span className="text-muted-foreground"> ({row.where.toLowerCase()})</span>
                  )}
                </dt>
                <dd className="shrink-0">
                  <Keys keys={row.keys} size="md" />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
