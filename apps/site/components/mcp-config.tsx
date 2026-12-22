"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@pantry/ui/components/tabs";
import { mcp } from "@/lib/content";
import { CopyButton } from "./copy-button";

/** The MCP setup snippet per client, with copy. */
export function McpConfig() {
  return (
    <Tabs
      defaultValue={mcp.configs[0]!.id}
      className="border-border bg-gray-2 overflow-hidden rounded-xl border"
    >
      <div className="border-border flex items-center justify-between gap-2 border-b py-1.5 pr-1.5 pl-3">
        <span className="text-muted-foreground text-xs">{mcp.configTitle}</span>
        <TabsList>
          {mcp.configs.map((config) => (
            <TabsTrigger key={config.id} value={config.id}>
              {config.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {mcp.configs.map((config) => (
        <TabsContent key={config.id} value={config.id} className="relative">
          <pre className="text-gray-11 overflow-x-auto p-4 pr-12 font-mono text-xs leading-5">
            <code>{config.code}</code>
          </pre>
          <CopyButton text={config.code} className="absolute top-2.5 right-2.5" />
        </TabsContent>
      ))}
    </Tabs>
  );
}
