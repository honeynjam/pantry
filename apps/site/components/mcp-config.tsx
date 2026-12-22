"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@pantry/ui/components/tabs";
import { connect } from "@/lib/content";
import { CopyButton } from "./copy-button";

/** How to connect each client, with copy. */
export function McpConfig() {
  return (
    <Tabs defaultValue={connect.configs[0]!.id} className="min-w-0">
      <TabsList>
        {connect.configs.map((config) => (
          <TabsTrigger key={config.id} value={config.id}>
            {config.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {connect.configs.map((config) => (
        <TabsContent key={config.id} value={config.id} className="flex-none">
          <figure className="border-border bg-surface-muted rounded-xl border">
            <figcaption className="border-border text-muted-foreground flex h-10 items-center justify-between border-b pr-1.5 pl-4 text-xs sm:pl-5">
              {config.where}
              <CopyButton text={config.code} />
            </figcaption>
            <pre className="text-foreground overflow-x-auto p-4 font-mono text-sm leading-6 sm:p-5">
              <code>{config.code}</code>
            </pre>
          </figure>
          <p className="text-text-secondary mt-3 text-pretty">{config.then}</p>
        </TabsContent>
      ))}
    </Tabs>
  );
}
