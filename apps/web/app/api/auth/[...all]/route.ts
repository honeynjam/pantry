import { convexBetterAuthNextJs } from "@convex-dev/better-auth/nextjs";
import { getConvexSiteUrl, getConvexUrl } from "@/lib/convex-env";

// Better Auth runs inside Convex, and next.config.ts sends /api/auth/* straight there. Requests only get here on a
// build without a Convex address. This passes them on if the server was started with one, else it says what's missing.
let handler: ReturnType<typeof convexBetterAuthNextJs>["handler"] | undefined;

function handle(request: Request, method: "GET" | "POST"): Promise<Response> | Response {
  const convexUrl = getConvexUrl();
  const convexSiteUrl = getConvexSiteUrl();
  if (!convexUrl || !convexSiteUrl) {
    return Response.json(
      {
        // `message` is where the auth client looks for it.
        message:
          "This server was built without NEXT_PUBLIC_CONVEX_URL and NEXT_PUBLIC_CONVEX_SITE_URL; it needs both. See the README troubleshooting list.",
      },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
  handler ??= convexBetterAuthNextJs({ convexUrl, convexSiteUrl }).handler;
  return handler[method](request);
}

export const GET = (request: Request) => handle(request, "GET");
export const POST = (request: Request) => handle(request, "POST");
