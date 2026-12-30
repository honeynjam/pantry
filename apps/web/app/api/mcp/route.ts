import { brand } from "@pantry/backend/brand";
import { SERVER_VERSION } from "@pantry/backend/version";
import {
  CHEF_INSTRUCTIONS,
  convexBackend,
  createToolCaller,
  createVerifyToken,
  OAUTH_PATHS,
  registerTools,
  SERVER_INSTRUCTIONS,
  type Audience,
  type PantryAuthExtra,
} from "@pantry/mcp";
import { createMcpHandler, getPublicOrigin, withMcpAuth } from "mcp-handler";
import { after } from "next/server";
import { getConvexUrl } from "@/lib/convex-env";

export const dynamic = "force-dynamic";

type Handler = (req: Request) => Promise<Response>;
let cached: { convexUrl: string; handler: Handler } | undefined;

/**
 * The MCP server (spec §6, §10b): `withMcpAuth(createMcpHandler(registerTools), verifyToken,
 * { required: true })`. A request without a live token (a personal API token or an OAuth access
 * token) gets a 401 with `WWW-Authenticate: Bearer resource_metadata=…`, so OAuth clients can find
 * /api/oauth/*. A tool call asks nothing first: the tool's own function checks the token, and a 401
 * still comes out here when it refuses. Stateless, so GET answers 405.
 */
function handlerFor(convexUrl: string): Handler {
  if (cached?.convexUrl !== convexUrl) {
    const backend = convexBackend(convexUrl);
    // A person's agent and a chef get different tools, so there's a server for each.
    const serverFor = (audience: Audience) =>
      createMcpHandler((server) => registerTools(server, { backend, audience }), {
        serverInfo: { name: brand.name, version: SERVER_VERSION },
        instructions: audience === "chefs" ? CHEF_INSTRUCTIONS : SERVER_INSTRUCTIONS,
      });
    const servers: Record<Audience, Handler> = {
      people: serverFor("people"),
      chefs: serverFor("chefs"),
    };
    // withMcpAuth has put who's calling on the request by the time this runs.
    const mcp: Handler = (req) =>
      servers[(req.auth?.extra as PantryAuthExtra | undefined)?.isChef ? "chefs" : "people"](req);
    const verifyToken = createVerifyToken(backend, {
      appUrl: getPublicOrigin,
      afterAnswer: after,
    });
    const guard = (handler: Handler, verify: typeof verifyToken) =>
      withMcpAuth(handler, verify, {
        required: true,
        // The 401 points OAuth clients (Claude, ChatGPT) at the metadata for this endpoint.
        resourceMetadataPath: OAUTH_PATHS.protectedResourceForMcp,
      });
    const askFirst: Handler = async (req) => {
      let unreachable = false;
      const answer = await guard(mcp, (request, token) =>
        verifyToken(request, token).catch((err: unknown) => {
          unreachable = true;
          throw err;
        }),
      )(req);
      // It makes a 401 of any failure, and an agent would throw away a good sign-in.
      if (!unreachable) return answer;
      const error = `${brand.name} can't reach its database. Try again in a moment.`;
      return Response.json({ error }, { status: 503 });
    };
    const callTool = createToolCaller({
      backend,
      serve: (req, auth, audience) => {
        req.auth = auth;
        return servers[audience](req);
      },
      verifyToken,
      appUrl: getPublicOrigin,
      afterAnswer: after,
    });
    cached = {
      convexUrl,
      handler: async (req) => {
        const call = await callTool(req);
        if (!call) return askFirst(req);
        // The tool is done by now. What's left is the same 401 as everywhere when its token was no good.
        const answer = guard(
          async () => call.response,
          async () => call.auth,
        );
        return answer(req);
      },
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
