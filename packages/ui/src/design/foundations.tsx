"use client";

import * as React from "react";
import { Badge } from "@pantry/ui/components/badge";
import { LabelChip } from "@pantry/ui/components/label-chip";
import { PriorityGlyph } from "@pantry/ui/components/priority-glyph";
import { StatusGlyph } from "@pantry/ui/components/status-glyph";
import {
  LABEL_COLORS,
  PRIORITY_LABEL,
  STATUS_CATEGORIES,
  STATUS_CATEGORY_LABEL,
  type Priority,
} from "@pantry/ui/lib/issue-meta";
import { cn } from "@pantry/ui/lib/utils";
import { useDesignBrand } from "./brand";
import { Section, Specimen, SubSection, TokenName } from "./section";

const GRAY_ROLES = [
  "App background",
  "Subtle background",
  "Element",
  "Hover",
  "Selected",
  "Subtle border",
  "Border",
  "Strong border",
  "Solid",
  "Solid hover",
  "Muted text",
  "Text",
] as const;

const SEMANTIC_TOKENS: ReadonlyArray<{ name: string; note: string; text?: boolean }> = [
  { name: "background", note: "sign-in, light page" },
  { name: "canvas", note: "behind the page, sidebar" },
  { name: "page", note: "the raised main area" },
  { name: "surface", note: "cards, lists" },
  { name: "surface-muted", note: "group headers, stat strip, code" },
  { name: "lane", note: "board columns" },
  { name: "tile", note: "cards on the board" },
  { name: "popover", note: "menus, dialogs" },
  { name: "hover", note: "hover fill (bg-accent)" },
  { name: "selected", note: "active row and nav" },
  { name: "foreground", note: "text", text: true },
  { name: "text-secondary", note: "descriptions", text: true },
  { name: "muted-foreground", note: "metadata", text: true },
  { name: "faint-foreground", note: "placeholders, disabled, decorative only", text: true },
  { name: "link-accent", note: "links, active nav ink", text: true },
  { name: "border", note: "hairlines" },
  { name: "border-strong", note: "hover borders" },
  { name: "input", note: "field borders" },
  { name: "ring", note: "keyboard focus" },
];

function Swatch({ color, className }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("block rounded-md shadow-[inset_0_0_0_1px_var(--border)]", className)}
      style={{ background: color }}
    />
  );
}

export function ColorSection() {
  return (
    <Section
      id="colour"
      title="Colour"
      description="Arc UI's palette: quiet neutrals and one blue. Blue marks the primary action, links and where you are; every other colour means something (status, urgent priority, labels, people). Everything is OKLCH."
    >
      <SubSection title="Neutral scale" hint="--gray-1 … --gray-12">
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-12">
          {GRAY_ROLES.map((role, index) => (
            <div key={role} className="flex min-w-0 flex-col gap-1.5">
              <Swatch color={`var(--gray-${index + 1})`} className="h-12" />
              <div className="flex flex-col">
                <span className="text-2xs text-foreground tabular">{index + 1}</span>
                <span className="text-2xs text-muted-foreground truncate" title={role}>
                  {role}
                </span>
              </div>
            </div>
          ))}
        </div>
      </SubSection>

      <SubSection title="Semantic tokens" hint="Arc's tokens under the names the app uses">
        <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          {SEMANTIC_TOKENS.map((token) => (
            <div key={token.name} className="flex h-8 items-center gap-3">
              {token.text ? (
                <span
                  className="border-border flex size-7 shrink-0 items-center justify-center rounded-sm border text-sm font-medium"
                  style={{ color: `var(--${token.name})` }}
                >
                  Aa
                </span>
              ) : (
                <Swatch color={`var(--${token.name})`} className="size-7 shrink-0" />
              )}
              <div className="flex min-w-0 flex-col">
                <TokenName className="text-foreground text-xs">--{token.name}</TokenName>
                <span className="text-2xs text-muted-foreground">{token.note}</span>
              </div>
            </div>
          ))}
        </div>
      </SubSection>

      <SubSection title="Primary" hint="--primary · Arc's accent">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { name: "--primary", note: "the one primary button per view" },
            { name: "--primary-hover", note: "primary button hover" },
            { name: "--primary-foreground", note: "text on primary" },
          ].map((token) => (
            <div key={token.name} className="flex flex-col gap-1.5">
              <Swatch color={`var(${token.name})`} className="h-10" />
              <TokenName className="text-foreground">{token.name}</TokenName>
              <span className="text-2xs text-muted-foreground">{token.note}</span>
            </div>
          ))}
        </div>
      </SubSection>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <SubSection title="Status categories" hint="--status-*">
          <Specimen className="flex-col items-stretch gap-0 p-1.5">
            {STATUS_CATEGORIES.map((category) => (
              <div key={category} className="flex h-8 items-center gap-2.5 rounded-sm px-2">
                <StatusGlyph category={category} />
                <span className="text-foreground text-sm">{STATUS_CATEGORY_LABEL[category]}</span>
                <TokenName className="ml-auto">{category}</TokenName>
              </div>
            ))}
          </Specimen>
        </SubSection>
        <SubSection title="Priority" hint="--priority-*">
          <Specimen className="flex-col items-stretch gap-0 p-1.5">
            {[1, 2, 3, 4, 0].map((value) => {
              const priority = value as Priority;
              return (
                <div key={priority} className="flex h-8 items-center gap-2.5 rounded-sm px-2">
                  <PriorityGlyph priority={priority} />
                  <span className="text-foreground text-sm">{PRIORITY_LABEL[priority]}</span>
                  <TokenName className="ml-auto">{priority}</TokenName>
                </div>
              );
            })}
            <div className="text-muted-foreground flex h-8 items-center px-2 text-xs">
              Shapes carry the meaning; only urgent is coloured.
            </div>
          </Specimen>
        </SubSection>
      </div>

      <SubSection title="Label palette" hint="--label-* (curated; users pick one per label)">
        <Specimen className="gap-2">
          {LABEL_COLORS.map((color) => (
            <LabelChip key={color} name={color[0]!.toUpperCase() + color.slice(1)} color={color} />
          ))}
        </Specimen>
      </SubSection>

      <SubSection
        title="Feedback"
        hint="state colours: errors, destructive actions, success · always with text or an icon"
      >
        <Specimen className="gap-2">
          <Badge variant="success">Synced</Badge>
          <Badge variant="warning">Token expires soon</Badge>
          <Badge variant="destructive">Revoked</Badge>
          <Badge>via MCP</Badge>
          <Badge>12</Badge>
        </Specimen>
      </SubSection>
    </Section>
  );
}

const TYPE_SCALE: ReadonlyArray<{
  token: string;
  px: string;
  use: string;
  className: string;
  sample: string;
}> = [
  {
    token: "text-4xl",
    px: "32/36",
    use: "landing display",
    className: "text-4xl font-medium tracking-[-0.03em]",
    sample: "A tracker your agents can use",
  },
  {
    token: "text-3xl",
    px: "24/32",
    use: "issue title",
    className: "text-3xl font-medium tracking-[-0.02em]",
    sample: "Sign-up guard rejects stale invites",
  },
  {
    token: "text-2xl",
    px: "20/26",
    use: "page title in the page",
    className: "text-2xl font-medium tracking-[-0.015em]",
    sample: "Northwind",
  },
  {
    token: "text-xl",
    px: "18/24",
    use: "page title in the header",
    className: "text-xl font-medium tracking-[-0.015em]",
    sample: "My issues",
  },
  {
    token: "text-lg",
    px: "15/22",
    use: "section title",
    className: "text-lg font-medium",
    sample: "Sub-issues",
  },
  {
    token: "text-base",
    px: "14/22",
    use: "descriptions, docs",
    className: "text-base",
    sample: "Agents read the context doc before they start.",
  },
  {
    token: "text-sm",
    px: "13/20",
    use: "UI default",
    className: "text-sm",
    sample: "Move to In Review and assign to me",
  },
  {
    token: "text-xs",
    px: "12/16",
    use: "metadata",
    className: "text-xs text-muted-foreground",
    sample: "Updated 3 min ago · via MCP",
  },
  {
    token: "text-2xs",
    px: "11/16",
    use: "keycaps, counters",
    className: "text-2xs text-muted-foreground",
    sample: "12 open · 3 in review",
  },
];

export function TypeSection() {
  const brand = useDesignBrand();
  return (
    <Section
      id="type"
      title="Typography"
      description="Inter for everything, Geist for the wordmark and Geist Mono for code and tokens. 13px is the UI default and 12px is metadata. Two weights only: 400 and 500. Issue keys, counts and dates are tabular figures, not mono."
    >
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {[
          {
            label: "Display",
            token: "--font-display",
            family: "Geist",
            className: "font-display text-2xl font-medium tracking-[-0.02em]",
            sample: "Ship the next issue",
          },
          {
            label: "UI",
            token: "--font-body",
            family: "Inter",
            className: "font-sans text-2xl",
            sample: "Ship the next issue",
          },
          {
            label: "Mono",
            token: "--font-mono",
            family: "Geist Mono",
            className: "font-mono text-2xl tracking-tight",
            sample: `${brand.tokenPrefix}x7Kq`,
          },
        ].map((face) => (
          <div key={face.label} className="border-border flex flex-col gap-3 rounded-lg border p-5">
            <div className="flex items-baseline justify-between">
              <span className="text-foreground text-xs font-medium">{face.label}</span>
              <TokenName>{face.token}</TokenName>
            </div>
            <span className={cn(face.className, "text-foreground")}>{face.sample}</span>
            <span className="text-muted-foreground text-xs">{face.family}</span>
          </div>
        ))}
      </div>

      <SubSection title="Scale" hint="size / line-height in px">
        <div className="divide-border border-border flex flex-col divide-y rounded-lg border">
          {TYPE_SCALE.map((row) => (
            <div
              key={row.token}
              className="grid grid-cols-[6.5rem_4rem_1fr] items-center gap-3 px-3 py-2.5 sm:grid-cols-[6.5rem_4rem_8rem_1fr]"
            >
              <TokenName className="text-foreground text-xs">{row.token}</TokenName>
              <span className="text-2xs text-muted-foreground tabular">{row.px}</span>
              <span className="text-muted-foreground hidden text-xs sm:block">{row.use}</span>
              <span className={cn("text-foreground min-w-0 truncate", row.className)}>
                {row.sample}
              </span>
            </div>
          ))}
        </div>
      </SubSection>

      <SubSection title="Figures and code" hint="tabular for numbers, mono for code">
        <Specimen className="text-muted-foreground gap-x-6 gap-y-2 text-xs">
          <span className="tabular">{brand.defaultKey}-128</span>
          <span className="tabular">Oct 26, 14:03</span>
          <span className="tabular">25 issues</span>
          <span className="font-mono">{brand.tokenPrefix}x7Kq••••</span>
        </Specimen>
      </SubSection>
    </Section>
  );
}

export function LayoutSection() {
  return (
    <Section
      id="layout"
      title="Shape and density"
      description="Soft concentric radii, hairlines and surface steps do the separating. Shadows only appear on overlays. Rows are 40px and controls 32px."
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <SubSection title="Radii" hint="--radius-*">
          <Specimen className="items-end gap-4">
            {[
              ["xs", "6"],
              ["sm", "10"],
              ["md", "14"],
              ["xl", "20"],
              ["2xl", "24"],
            ].map(([name, px]) => (
              <div key={name} className="flex flex-col items-center gap-1.5">
                <span
                  className="border-border-strong bg-muted size-10 border"
                  style={{ borderRadius: `${px}px` }}
                />
                <span className="text-2xs text-muted-foreground font-mono">
                  {name} · {px}
                </span>
              </div>
            ))}
          </Specimen>
        </SubSection>
        <SubSection title="Elevation" hint="--shadow-raised / --shadow-overlay">
          <Specimen className="bg-muted gap-6">
            <div className="bg-background text-muted-foreground flex h-14 w-28 items-center justify-center rounded-lg text-xs">
              flat
            </div>
            <div className="bg-background text-muted-foreground shadow-raised flex h-14 w-28 items-center justify-center rounded-lg text-xs">
              raised
            </div>
            <div className="bg-popover text-muted-foreground shadow-overlay flex h-14 w-28 items-center justify-center rounded-lg text-xs">
              overlay
            </div>
          </Specimen>
        </SubSection>
      </div>
      <SubSection title="Density" hint="--row-height, --control-height*, --menu-item-height">
        <div className="divide-border border-border flex flex-col divide-y rounded-lg border">
          {[
            { token: "--row-height", px: 40, use: "list rows" },
            { token: "--control-height-large", px: 38, use: "forms, dialogs' primary actions" },
            { token: "--control-height", px: 32, use: "buttons, inputs, sidebar rows" },
            { token: "--menu-item-height", px: 30, use: "menu rows" },
            { token: "--control-height-small", px: 28, use: "inline property pickers, toolbars" },
          ].map((row) => (
            <div key={row.token} className="flex items-center gap-4 px-3 py-2">
              <span
                className="bg-primary-subtle w-24 shrink-0 rounded-sm"
                style={{ height: row.px }}
                aria-hidden
              />
              <TokenName className="text-foreground w-40 text-xs">{row.token}</TokenName>
              <span className="text-2xs text-muted-foreground tabular">{row.px}px</span>
              <span className="text-muted-foreground hidden text-xs sm:block">{row.use}</span>
            </div>
          ))}
        </div>
      </SubSection>
    </Section>
  );
}
