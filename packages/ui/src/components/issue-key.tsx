import * as React from "react";
import { cn } from "@pantry/ui/lib/utils";

/**
 * An issue key like `PAN-42`: muted caption text with tabular digits, always on one line. In a list, `column` makes
 * every key as wide as the list's longest one, so what comes after it lines up; the list sets that with `keyColumn`.
 */
function IssueKey({
  value,
  column = false,
  className,
  ...props
}: React.ComponentProps<"span"> & { value: string; column?: boolean }) {
  return (
    <span
      data-slot="issue-key"
      className={cn(
        "text-muted-foreground tabular shrink-0 text-xs whitespace-nowrap",
        // The longest keys, hidden and without height: they only give the column its width.
        column &&
          "min-w-14 before:invisible before:block before:h-0 before:overflow-hidden before:whitespace-pre before:content-(--key-column)",
        className,
      )}
      {...props}
    >
      {value}
    </span>
  );
}

/**
 * The style a list needs for its `IssueKey column`s: the longest key of each space, one per line. The browser measures
 * them, because `WWW-1` can be wider than `LIL-12`. Digits are all the same width, so they become zeros and the style
 * only changes when a key gets longer.
 */
function keyColumn(keys: Iterable<string>): React.CSSProperties {
  const longest = new Map<string, string>();
  for (const key of keys) {
    const dash = key.lastIndexOf("-");
    const space = dash < 0 ? key : key.slice(0, dash);
    if (key.length > (longest.get(space)?.length ?? 0)) {
      longest.set(space, dash < 0 ? key : `${space}-${"0".repeat(key.length - dash - 1)}`);
    }
  }
  const lines = [...longest.values()].sort().join("\\a ");
  return { "--key-column": `"${lines}"` } as React.CSSProperties;
}

export { IssueKey, keyColumn };
