import * as React from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { shortcut } from "@pantry/app/shortcuts";
import { PantryAvatar } from "@pantry/ui/components/pantry-avatar";
import { BRAND_AVATAR } from "@/lib/brand-avatar";
import { TOOL_NAMES } from "@/lib/docs/mcp";
import {
  agents,
  connect,
  faq,
  finalCta,
  footer,
  hero,
  keyboard,
  leftOut,
  links,
  selfHost,
  spaces,
  worksWith,
} from "@/lib/content";
import { CtaRow, RunsOn } from "./cta";
import { Faq } from "./faq";
import { Keys } from "./keys";
import * as Logos from "./logos";
import { McpConfig } from "./mcp-config";
import { HeroMockup } from "./mockups/hero-mockup";
import { BoardPicture, BriefPicture, PalettePicture, RecordPicture } from "./mockups/pictures";
import { PantryLogo } from "./pantry-logo";
import { Container, Section, SectionHeader } from "./section";

export function Hero() {
  return (
    <section className="overflow-x-clip pt-14 pb-14 sm:pt-20 sm:pb-20">
      <Container>
        <h1 className="font-display text-display max-w-3xl">{hero.title}</h1>
        <p className="text-lede text-text-secondary mt-5 max-w-[38rem] text-pretty">{hero.lede}</p>
        <CtaRow className="mt-8" />
        <RunsOn className="mt-5" />
        <div className="mt-12 sm:mt-16">
          <HeroMockup />
        </div>
        <div className="mt-14 flex flex-col gap-5 sm:mt-20">
          <h2 className="text-muted-foreground text-base font-normal tracking-normal">
            {worksWith.title}
          </h2>
          <ul className="flex flex-wrap items-center gap-x-8 gap-y-4">
            {worksWith.list.map((name) => {
              const Logo = Logos[`${name}Logo`];
              return (
                <li key={name} className="text-text-secondary flex items-center gap-2 text-base">
                  <Logo className="size-4.5" />
                  {worksWith.names[name]}
                </li>
              );
            })}
          </ul>
        </div>
      </Container>
    </section>
  );
}

export function Agents() {
  return (
    <Section id={agents.id} className="border-border-subtle border-t">
      <SectionHeader title={agents.title} lede={agents.lede} />
      <div className="mt-10 grid gap-x-6 gap-y-10 lg:mt-12 lg:grid-cols-2">
        <Figure {...agents.brief}>
          <BriefPicture />
        </Figure>
        <Figure {...agents.record}>
          <RecordPicture />
        </Figure>
      </div>
    </Section>
  );
}

function Figure({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      {children}
      <h3 className="mt-5 text-xl">{title}</h3>
      <p className="text-text-secondary mt-1 max-w-md text-pretty">{body}</p>
    </div>
  );
}

export function Connect() {
  return (
    <Section className="pt-0 sm:pt-0 lg:pt-0">
      <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[1fr_1.25fr]">
        <div>
          <SectionHeader title={connect.title} lede={connect.lede} />
          <p className="text-text-secondary mt-4 text-pretty">{connect.tools(TOOL_NAMES.length)}</p>
          <Link
            href="/docs/mcp-tools"
            className="text-link mt-4 inline-block underline-offset-4 hover:underline"
          >
            {connect.toolsLink}
          </Link>
        </div>
        <McpConfig />
      </div>
    </Section>
  );
}

export function Spaces() {
  return (
    <Section className="border-border-subtle border-t">
      <SectionHeader title={spaces.title} lede={spaces.lede} />
      <div className="mt-10 lg:mt-12">
        <BoardPicture />
      </div>
    </Section>
  );
}

export function Keyboard() {
  return (
    <Section className="pt-0 sm:pt-0 lg:pt-0">
      <div className="grid items-center gap-x-16 gap-y-10 lg:grid-cols-[1.25fr_1fr]">
        <div className="min-w-0 max-lg:order-last">
          <PalettePicture />
        </div>
        <div>
          <SectionHeader title={keyboard.title} lede={keyboard.lede} />
          <dl className="mt-6">
            {keyboard.shortcuts.map(({ id, label }) => (
              <div
                key={id}
                className="border-border-subtle flex h-11 items-center justify-between gap-6 border-t"
              >
                <dt>{label}</dt>
                <dd>
                  <Keys keys={shortcut(id).display} size="md" />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </Section>
  );
}

export function SelfHost() {
  return (
    <Section id={selfHost.id} className="border-border-subtle border-t">
      <SectionHeader title={selfHost.title} lede={selfHost.lede} />
      <ol className="mt-10 grid gap-x-8 gap-y-8 md:grid-cols-3 lg:mt-12">
        {selfHost.steps.map((step, index) => (
          <li key={step.title} className="border-border border-t pt-5">
            <span aria-hidden className="text-muted-foreground tabular">
              {index + 1}
            </span>
            <h3 className="mt-3 text-xl">{step.title}</h3>
            <p className="text-text-secondary mt-1 text-pretty">{step.body}</p>
          </li>
        ))}
      </ol>
      <Link
        href="/docs/deploy"
        className="text-link mt-8 inline-block underline-offset-4 hover:underline"
      >
        {selfHost.guide}
      </Link>
    </Section>
  );
}

export function LeftOut() {
  return (
    <Section className="border-border-subtle border-t">
      <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[1fr_1.25fr]">
        <SectionHeader title={leftOut.title} lede={leftOut.lede} />
        <ul className="grid gap-x-8 sm:grid-cols-2">
          {leftOut.items.map((item) => (
            <li
              key={item}
              className="border-border-subtle text-text-secondary flex h-12 items-center gap-3 border-b"
            >
              <X aria-hidden className="text-muted-foreground size-4" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

export function Questions() {
  return (
    <Section className="border-border-subtle border-t">
      <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[1fr_1.25fr]">
        <SectionHeader title={faq.title} />
        <Faq items={faq.items} />
      </div>
    </Section>
  );
}

const SHELF = ["toast", "honey", "loaf", "jam", "egg", "cookie", "cheese"] as const;

export function FinalCta() {
  return (
    <Section className="border-border-subtle border-t">
      <div className="flex flex-col items-center text-center">
        <div className="mb-8 flex items-end gap-2">
          {SHELF.map((shape) => (
            <PantryAvatar
              key={shape}
              seed={shape}
              shape={shape}
              {...(shape === BRAND_AVATAR.shape && BRAND_AVATAR)}
              className="size-10"
            />
          ))}
        </div>
        <SectionHeader title={finalCta.title} lede={finalCta.lede} />
        <CtaRow className="mt-8 justify-center" />
      </div>
    </Section>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-border-subtle bg-canvas border-t py-12">
      <Container>
        <div className="flex flex-col gap-10 sm:flex-row sm:justify-between">
          <div className="max-w-xs">
            <PantryLogo className="text-lg" />
            <p className="text-muted-foreground mt-3 text-base">{footer.tagline}</p>
          </div>
          <div className="flex gap-16">
            {footer.columns.map((column) => (
              <div key={column.title}>
                <h2 className="text-base tracking-normal">{column.title}</h2>
                <ul className="mt-2">
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="text-muted-foreground hover:text-foreground inline-flex py-1 text-base transition-colors duration-(--duration-instant)"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="border-border-subtle text-muted-foreground mt-12 flex flex-wrap items-center justify-between gap-4 border-t pt-6 text-xs">
          <span>{footer.legal}</span>
          <a
            href={links.repo}
            className="hover:text-foreground flex items-center gap-1.5 transition-colors duration-(--duration-instant)"
          >
            <Logos.GitHubLogo className="size-3.5" />
            honeynjam/pantry
          </a>
        </div>
      </Container>
    </footer>
  );
}
