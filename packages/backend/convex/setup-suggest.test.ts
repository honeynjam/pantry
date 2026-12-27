import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import {
  cleanIconUrl,
  customDomain,
  iconCandidates,
  isPublicHostname,
  nameFromDomain,
  siteName,
} from "./lib/siteInfo";
import { setupTest } from "./test.setup";

const owner = { subject: "user-owner", name: "Kris", email: "kris@example.com" };

describe("siteInfo", () => {
  it("only offers work domains", () => {
    expect(customDomain("kris@acme.com")).toBe("acme.com");
    expect(customDomain(" Kris@Acme.CO.UK ")).toBe("acme.co.uk");
    expect(customDomain("kris@gmail.com")).toBeNull();
    expect(customDomain("kris@outlook.com")).toBeNull();
    expect(customDomain("kris@example.com")).toBeNull();
    expect(customDomain("kris@localhost")).toBeNull();
    expect(customDomain("kris@10.0.0.1")).toBeNull();
    expect(customDomain("kris@[::1]")).toBeNull();
    expect(customDomain("kris@acme.internal")).toBeNull();
    expect(customDomain("kris@acme.com:8080")).toBeNull();
    expect(customDomain("not an email")).toBeNull();
  });

  it("refuses hosts that aren't public names", () => {
    expect(isPublicHostname("acme.com")).toBe(true);
    expect(isPublicHostname("xn--bcher-kva.example")).toBe(false);
    expect(isPublicHostname("169.254.169.254")).toBe(false);
    expect(isPublicHostname("-acme.com")).toBe(false);
    expect(isPublicHostname("acme")).toBe(false);
  });

  it("makes a name from the domain", () => {
    expect(nameFromDomain("acme.com")).toBe("Acme");
    expect(nameFromDomain("acme.co.uk")).toBe("Acme");
    expect(nameFromDomain("big-shop.io")).toBe("Big Shop");
    expect(nameFromDomain("www.acme.com")).toBe("Acme");
  });

  it("reads the site's name", () => {
    expect(
      siteName(`<meta property="og:site_name" content="Acme &amp; Co"><title>Home</title>`),
    ).toBe("Acme & Co");
    expect(siteName(`<meta name="application-name" content="Acme">`)).toBe("Acme");
    expect(siteName(`<title>\n  Acme | Tools for builders </title>`)).toBe("Acme");
    expect(siteName(`<title>Acme — Home</title>`)).toBe("Acme");
    expect(siteName(`<title>Acme-Ware</title>`)).toBe("Acme-Ware");
    expect(siteName(`<p>nothing</p>`)).toBeNull();
  });

  it("ranks icons and keeps only https ones", () => {
    const html = `
      <link rel="icon" href="/favicon-16.png" sizes="16x16">
      <link rel="mask-icon" href="/mask.svg">
      <link rel='apple-touch-icon' href='https://cdn.acme.com/touch.png'>
      <link rel="icon" type="image/svg+xml" href="/icon.svg">
      <link rel="icon" href="http://acme.com/insecure.png">
      <link rel="icon" href="https://127.0.0.1/ip.png">`;
    expect(iconCandidates(html, "https://acme.com/")).toEqual([
      "https://cdn.acme.com/touch.png",
      "https://acme.com/icon.svg",
      "https://acme.com/favicon-16.png",
      "https://acme.com/favicon.ico",
    ]);
  });

  it("keeps only https icon URLs on public hosts", () => {
    expect(cleanIconUrl("https://acme.com/icon.png")).toBe("https://acme.com/icon.png");
    expect(cleanIconUrl("http://acme.com/icon.png")).toBeUndefined();
    expect(cleanIconUrl("javascript:alert(1)")).toBeUndefined();
    expect(cleanIconUrl("/relative.png")).toBeUndefined();
    expect(cleanIconUrl(undefined)).toBeUndefined();
  });
});

function site(
  pages: Record<string, { status?: number; type?: string; body?: string; location?: string }>,
) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = String(input);
      calls.push(url);
      const page = pages[url];
      if (!page) return new Response("missing", { status: 404 });
      return new Response(page.body ?? "", {
        status: page.status ?? 200,
        headers: {
          "content-type": page.type ?? "text/html; charset=utf-8",
          ...(page.location ? { location: page.location } : {}),
        },
      });
    }),
  );
  return calls;
}

describe("setup.suggestWorkspace", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("suggests the site's name and a working icon for a work address", async () => {
    const calls = site({
      "https://acme.com/": { status: 301, location: "https://www.acme.com/" },
      "https://www.acme.com/": {
        body: `<title>Acme | Home</title><link rel="apple-touch-icon" href="/broken.png"><link rel="icon" href="/icon.png" sizes="32x32">`,
      },
      "https://www.acme.com/icon.png": { type: "image/png", body: "png" },
    });
    const t = setupTest();
    expect(await t.action(api.setup.suggestWorkspace, { email: "kris@acme.com" })).toEqual({
      domain: "acme.com",
      name: "Acme",
      iconUrl: "https://www.acme.com/icon.png",
    });
    expect(calls).toContain("https://www.acme.com/broken.png");
  });

  it("falls back to the domain when the site can't be read", async () => {
    site({});
    const t = setupTest();
    expect(await t.action(api.setup.suggestWorkspace, { email: "kris@big-shop.io" })).toEqual({
      domain: "big-shop.io",
      name: "Big Shop",
      iconUrl: null,
    });
  });

  it("doesn't follow redirects to plain http or private hosts", async () => {
    const calls = site({
      "https://acme.com/": { status: 302, location: "http://acme.com/" },
      "https://www.acme.com/": { status: 302, location: "https://10.0.0.1/" },
    });
    const t = setupTest();
    const result = await t.action(api.setup.suggestWorkspace, { email: "kris@acme.com" });
    expect(result).toMatchObject({ name: "Acme", iconUrl: null });
    expect(calls).toEqual(["https://acme.com/", "https://www.acme.com/"]);
  });

  it("fetches nothing for personal mail", async () => {
    const calls = site({});
    const t = setupTest();
    expect(await t.action(api.setup.suggestWorkspace, { email: "kris@gmail.com" })).toBeNull();
    expect(calls).toEqual([]);
  });

  it("stops answering once setup is done", async () => {
    const calls = site({});
    const t = setupTest();
    await t.withIdentity(owner).mutation(api.setup.createWorkspace, {});
    expect(await t.action(api.setup.suggestWorkspace, { email: "kris@acme.com" })).toBeNull();
    expect(calls).toEqual([]);
  });
});

describe("workspace icon", () => {
  it("keeps the icon setup was given, and only https ones", async () => {
    const t = setupTest();
    const { workspaceId } = await t.withIdentity(owner).mutation(api.setup.createWorkspace, {
      workspaceName: "Acme",
      iconUrl: "https://acme.com/icon.png",
    });
    expect((await t.run((ctx) => ctx.db.get("workspaces", workspaceId)))?.iconUrl).toBe(
      "https://acme.com/icon.png",
    );

    const other = setupTest();
    const { workspaceId: plainId } = await other
      .withIdentity(owner)
      .mutation(api.setup.createWorkspace, { iconUrl: "http://acme.com/icon.png" });
    expect((await other.run((ctx) => ctx.db.get("workspaces", plainId)))?.iconUrl).toBeUndefined();
  });

  it("lets only the owner remove it", async () => {
    const t = setupTest();
    const { workspaceId } = await t.withIdentity(owner).mutation(api.setup.createWorkspace, {
      iconUrl: "https://acme.com/icon.png",
    });
    await t.run(async (ctx) => {
      await ctx.db.insert("members", {
        workspaceId,
        userId: "user-member",
        displayName: "Sam",
        role: "member",
      });
    });
    await expect(
      t
        .withIdentity({ subject: "user-member", name: "Sam" })
        .mutation(api.workspace.removeIcon, {}),
    ).rejects.toThrow();
    await t.withIdentity(owner).mutation(api.workspace.removeIcon, {});
    expect((await t.run((ctx) => ctx.db.get("workspaces", workspaceId)))?.iconUrl).toBeUndefined();
  });
});
