/** One findable place in the docs: a page's opening, or a heading and the text under it. */
export type SearchEntry = {
  href: string;
  /** The page's slug, for its icon. */
  slug: string;
  page: string;
  /** Unset for the opening of the page. */
  heading?: string;
  text: string;
};

export type SearchHit = SearchEntry & { excerpt?: string };

const words = (value: string) =>
  value
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter(Boolean);

/** How well one word matches a title: the whole word beats the start of one, which beats the middle. */
function titleScore(title: string, term: string): number {
  const all = words(title);
  if (all.includes(term)) return 3;
  if (all.some((word) => word.startsWith(term))) return 2;
  return title.toLowerCase().includes(term) ? 1 : 0;
}

/** A line of text around the first match, cut at word boundaries. */
function excerptAround(text: string, term: string, length = 96): string | undefined {
  const at = text.toLowerCase().indexOf(term);
  if (at < 0) return undefined;
  const from = at < 32 ? 0 : text.indexOf(" ", at - 32) + 1;
  const cut = text.slice(from, from + length);
  const end = from + length < text.length ? cut.lastIndexOf(" ") : cut.length;
  return `${from > 0 ? "…" : ""}${cut.slice(0, end)}${from + length < text.length ? "…" : ""}`;
}

/** Entries that contain every word of the query, best first: headings, then page titles, then text. */
export function searchDocs(entries: SearchEntry[], query: string, limit = 12): SearchHit[] {
  const terms = words(query);
  if (terms.length === 0) return [];
  const scored: { entry: SearchEntry; score: number; order: number }[] = [];
  entries.forEach((entry, order) => {
    let score = 0;
    for (const term of terms) {
      const heading = titleScore(entry.heading ?? entry.page, term);
      const page = entry.heading ? titleScore(entry.page, term) : 0;
      const text = entry.text.toLowerCase().includes(term) ? 1 : 0;
      if (heading + page + text === 0) return;
      score += heading * 10 + page * 3 + text;
    }
    // The page itself comes before its sections when both match equally well.
    scored.push({ entry, score: score + (entry.heading ? 0 : 5), order });
  });
  return scored
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map(({ entry }) => ({ ...entry, excerpt: excerptAround(entry.text, terms[0]!) }));
}
