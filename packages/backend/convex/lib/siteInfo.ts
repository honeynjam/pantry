/**
 * Setup's name and icon suggestion (PAN-24): when the owner signs up with a work address like
 * you@acme.com, setup reads https://acme.com once and offers the site's name and icon for the
 * workspace. The parsing here is plain string work so it can be tested without a network; the
 * fetching lives in setup.suggestWorkspace.
 */

const MAX_NAME_LENGTH = 80;
const MAX_URL_LENGTH = 2000;

/** Personal mail providers: their domain says nothing about the workspace. */
const PERSONAL_MAIL = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "hotmail.co.uk",
  "live.com",
  "msn.com",
  "yahoo.com",
  "yahoo.co.uk",
  "ymail.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "pm.me",
  "gmx.com",
  "gmx.de",
  "gmx.net",
  "web.de",
  "mail.com",
  "yandex.com",
  "yandex.ru",
  "zoho.com",
  "fastmail.com",
  "hey.com",
  "tutanota.com",
  "tuta.io",
  "qq.com",
  "163.com",
  "126.com",
  "mail.ru",
  "duck.com",
]);

/** Names that never point at a public website. */
const PRIVATE_SUFFIXES = [
  "localhost",
  "local",
  "internal",
  "lan",
  "home",
  "corp",
  "test",
  "invalid",
  "example",
  "onion",
];

/**
 * A hostname we're willing to fetch: at least two labels, letters/digits/hyphens only, and a
 * letters-only top-level domain. That rules out IP addresses (v4 and v6), ports and anything with
 * a path or credentials, so the request can only go to a public name over https.
 */
export function isPublicHostname(host: string): boolean {
  if (host.length === 0 || host.length > 253) return false;
  const labels = host.split(".");
  if (labels.length < 2) return false;
  const label = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
  if (!labels.every((part) => label.test(part))) return false;
  const tld = labels[labels.length - 1]!;
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(tld)) return false;
  return !PRIVATE_SUFFIXES.includes(tld);
}

/**
 * The website to look at for an email address, or null for personal mail, the reserved example
 * domains and anything that isn't a public hostname.
 */
export function customDomain(email: string): string | null {
  const at = email.trim().lastIndexOf("@");
  if (at < 1) return null;
  const domain = email
    .trim()
    .slice(at + 1)
    .toLowerCase()
    .replace(/\.$/, "");
  if (!isPublicHostname(domain)) return null;
  if (PERSONAL_MAIL.has(domain)) return null;
  if (/^example\.(?:com|net|org)$/.test(domain)) return null;
  return domain;
}

/** "acme.co.uk" → "Acme", "big-shop.com" → "Big Shop": what to offer when the site says nothing. */
export function nameFromDomain(domain: string): string {
  const labels = domain.replace(/^www\./, "").split(".");
  // The registrable part is the longest label before the suffix ("acme" in acme.co.uk).
  const head =
    labels.length > 2 && labels[labels.length - 2]!.length <= 3
      ? labels.slice(0, -2)
      : labels.slice(0, -1);
  const word = head[head.length - 1] ?? labels[0]!;
  return word
    .split("-")
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join(" ");
}

type Tag = { name: string; attrs: Record<string, string> };

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  middot: "·",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n =
        code[1] === "x" || code[1] === "X"
          ? parseInt(code.slice(2), 16)
          : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

function tags(html: string): Tag[] {
  const found: Tag[] = [];
  for (const match of html.matchAll(/<(meta|link)\b([^>]*)>/gi)) {
    const attrs: Record<string, string> = {};
    for (const attr of match[2]!.matchAll(
      /([a-zA-Z_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g,
    )) {
      attrs[attr[1]!.toLowerCase()] = decodeEntities(attr[2] ?? attr[3] ?? attr[4] ?? "");
    }
    found.push({ name: match[1]!.toLowerCase(), attrs });
  }
  return found;
}

function clean(text: string | undefined): string | null {
  const value = text?.replace(/\s+/g, " ").trim();
  return value ? value.slice(0, MAX_NAME_LENGTH) : null;
}

/**
 * The site's own name: og:site_name, then application-name, then the first part of the title
 * ("Acme | Home" → "Acme"). Null when the page names nothing.
 */
export function siteName(html: string): string | null {
  const head = html.slice(0, 200_000);
  const metas = tags(head).filter((tag) => tag.name === "meta");
  const meta = (key: string) =>
    clean(
      metas.find((tag) => (tag.attrs.property ?? tag.attrs.name)?.toLowerCase() === key)?.attrs
        .content,
    );
  const named =
    meta("og:site_name") ?? meta("application-name") ?? meta("apple-mobile-web-app-title");
  if (named) return named;
  const title = clean(decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? ""));
  if (!title) return null;
  return clean(title.split(/\s+[|–—·:-]\s+/)[0]);
}

/** An https URL, resolved against the page, short enough to store; null otherwise. */
export function httpsUrl(href: string, base: string): string | null {
  try {
    const url = new URL(href.trim(), base);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (!isPublicHostname(url.hostname)) return null;
    const value = url.toString();
    return value.length <= MAX_URL_LENGTH ? value : null;
  } catch {
    return null;
  }
}

/**
 * The page's icons, best first: an apple-touch-icon (square, 180px, made to sit on a tile), then
 * an SVG or large icon, then any other icon, then /favicon.ico. Mask icons are left out: they're
 * one-colour outlines meant for Safari's pinned tabs.
 */
export function iconCandidates(html: string, pageUrl: string): string[] {
  const scored: { url: string; score: number }[] = [];
  for (const tag of tags(html.slice(0, 200_000))) {
    if (tag.name !== "link" || !tag.attrs.href) continue;
    const rel = (tag.attrs.rel ?? "").toLowerCase().split(/\s+/);
    if (!rel.some((part) => part === "icon" || part.startsWith("apple-touch-icon"))) continue;
    const url = httpsUrl(tag.attrs.href, pageUrl);
    if (!url) continue;
    const size = Math.max(
      0,
      ...(tag.attrs.sizes ?? "")
        .split(/\s+/)
        .map((entry) => parseInt(entry.split("x")[0] ?? "", 10))
        .filter(Number.isFinite),
    );
    const svg = (tag.attrs.type ?? "").includes("svg") || /\.svg(?:$|\?)/i.test(url);
    const score = rel.some((part) => part.startsWith("apple-touch-icon"))
      ? 3
      : svg || size >= 32
        ? 2
        : 1;
    scored.push({ url, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const urls = scored.map((entry) => entry.url);
  const fallback = httpsUrl("/favicon.ico", pageUrl);
  if (fallback) urls.push(fallback);
  return [...new Set(urls)];
}

/** What createWorkspace accepts as an icon: an https URL on a public host, or nothing. */
export function cleanIconUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return httpsUrl(value, "https://invalid.invalid") ?? undefined;
  } catch {
    return undefined;
  }
}
