import { buildSearchIndex } from "@/lib/docs/search-index";

/** The docs search index, built once with the site and fetched the first time someone opens search. */
export const dynamic = "force-static";

export async function GET() {
  return Response.json(await buildSearchIndex());
}
