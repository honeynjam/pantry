import { convexBackend, createWorkHandler } from "@pantry/mcp";
import { getConvexUrl } from "@/lib/convex-env";

export const dynamic = "force-dynamic";

let cached: { convexUrl: string; handler: ReturnType<typeof createWorkHandler> } | undefined;

/** Whether a chef's agent has something to do (packages/mcp/src/work.ts). POST: asking is a sign of life. */
export async function POST(req: Request): Promise<Response> {
  const convexUrl = getConvexUrl();
  if (!convexUrl)
    return new Response(
      "This server was built without NEXT_PUBLIC_CONVEX_URL; see the README troubleshooting list.\n",
      { status: 503 },
    );
  if (cached?.convexUrl !== convexUrl)
    cached = { convexUrl, handler: createWorkHandler(convexBackend(convexUrl)) };
  return cached.handler(req);
}
