import type { ReactNode } from "react";
import { DocsShell } from "@/components/docs/docs-shell";
import { getStarCount } from "@/lib/github";
import { version } from "@/package.json";
import "./docs.css";

export default async function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <DocsShell stars={await getStarCount()} version={version}>
      {children}
    </DocsShell>
  );
}
