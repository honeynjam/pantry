import { brand } from "@pantry/backend/brand";
import { SERVER_VERSION } from "@pantry/backend/version";
import {
  CHEF_INSTRUCTIONS,
  convexBackend,
  createVerifyToken,
  OAUTH_PATHS,
  registerTools,
  SERVER_INSTRUCTIONS,
  type Audience,
  type PantryAuthExtra,
} from "@pantry/mcp";
import { createMcpHandler, getPublicOrigin, withMcpAuth } from "mcp-handler";
import { getConvexUrl } from "@/lib/convex-env";

export const dynamic = "force-dynamic";

type Handler = (req: Request) => Promise<Response>;
let cached: { convexUrl: string; handler: Handler } | undefined;

/**
 * The MCP server (spec §6, §10b): `withMcpAuth(createMcpHandler(registerTools), verifyToken,
 * { required: true })`. A request without a live token (a personal API token or an OAuth access
 * token) gets a 401 before any tool runs, with `WWW-Authenticate: Bearer resource_metadata=…` so
 * OAuth clients can find /api/oauth/*; each tool passes the token on to Convex, which checks it
 * again. Stateless, so GET answers 405.
 */
function handlerFor(convexUrl: string): Handler {
  if (cached?.convexUrl !== convexUrl) {
    const backend = convexBackend(convexUrl);
    // A person's agent and a chef get different tools, so there's a server for each.
    const serve = (audience: Audience) =>
      createMcpHandler((server) => registerTools(server, { backend, audience }), {
        serverInfo: { name: brand.name, version: SERVER_VERSION },
        instructions: audience === "chefs" ? CHEF_INSTRUCTIONS : SERVER_INSTRUCTIONS,
      });
    const people = serve("people");
    const chefs = serve("chefs");
    // withMcpAuth has put who's calling on the request by the time this runs.
    const mcp: Handler = (req) =>
      (req.auth?.extra as PantryAuthExtra | undefined)?.isChef ? chefs(req) : people(req);
    const verifyToken = createVerifyToken(backend, { appUrl: getPublicOrigin });
    cached = {
      convexUrl,
      handler: withMcpAuth(mcp, verifyToken, {
        required: true,
        // The 401 points OAuth clients (Claude, ChatGPT) at the metadata for this endpoint.
        resourceMetadataPath: OAUTH_PATHS.protectedResourceForMcp,
      }),
    };
  }
  return cached.handler;
}

async function handle(req: Request): Promise<Response> {
  const convexUrl = getConvexUrl();
  if (!convexUrl) {
    return Response.json(
      {
        error:
          "This server was built without NEXT_PUBLIC_CONVEX_URL; see the README troubleshooting list.",
      },
      { status: 503 },
    );
  }
  return handlerFor(convexUrl)(req);
}

export { handle as DELETE, handle as GET, handle as POST };
