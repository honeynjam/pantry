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
        <TabsContent
          key={config.id}
          value={config.id}
          className="border-border bg-surface-muted relative flex-none rounded-xl border"
        >
          <pre className="text-foreground overflow-x-auto p-4 pr-14 font-mono text-sm leading-6 sm:p-5 sm:pr-14">
            <code>{config.code}</code>
          </pre>
          <CopyButton text={config.code} className="bg-surface-muted absolute top-2.5 right-2.5" />
        </TabsContent>
      ))}
    </Tabs>
  );
}
