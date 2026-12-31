// Spike code from docs/spikes/local-mode.md. Not built, linted or used by anything.
// The code of apps/web/app/api/mcp/route.ts and api/chef/work, served from a Convex HTTP action.
//
// In convex/http.ts, load it inside the action so the other routes stay fast:
//   http.route({ path: "/api/mcp", method: "POST", handler: httpAction(async (ctx, req) =>
//     (await import("./mcpHttp")).mcp(ctx, req)) });
import {
  CHEF_INSTRUCTIONS,
  createToolCaller,
  createVerifyToken,
  createWorkHandler,
  OAUTH_PATHS,
  registerTools,
  SERVER_INSTRUCTIONS,
  type Audience,
  type Backend,
  type PantryAuthExtra,
} from "@pantry/mcp";
import { createMcpHandler, getPublicOrigin, withMcpAuth } from "mcp-handler";
import type { ActionCtx } from "./_generated/server";
import { brand } from "./lib/brand";
import { SERVER_VERSION } from "./lib/version";

type Handler = (req: Request) => Promise<Response>;

/** Straight to the functions: no HTTP client, no second trip. */
const ctxBackend = (ctx: ActionCtx): Backend => ({
  query: (fn, args) => ctx.runQuery(fn, args as never),
  mutation: (fn, args) => ctx.runMutation(fn, args as never),
  action: (fn, args) => ctx.runAction(fn, args as never),
});

function mcpHandler(backend: Backend, afterAnswer: (work: () => Promise<void>) => void): Handler {
  const serverFor = (audience: Audience) =>
    createMcpHandler((server) => registerTools(server, { backend, audience }), {
      serverInfo: { name: brand.name, version: SERVER_VERSION },
      instructions: audience === "chefs" ? CHEF_INSTRUCTIONS : SERVER_INSTRUCTIONS,
    });
  const servers: Record<Audience, Handler> = {
    people: serverFor("people"),
    chefs: serverFor("chefs"),
  };
  const mcp: Handler = (req) =>
    servers[(req.auth?.extra as PantryAuthExtra | undefined)?.isChef ? "chefs" : "people"](req);
  const verifyToken = createVerifyToken(backend, { appUrl: getPublicOrigin, afterAnswer });
  const guard = (handler: Handler, verify: typeof verifyToken) =>
    withMcpAuth(handler, verify, {
      required: true,
      resourceMetadataPath: OAUTH_PATHS.protectedResourceForMcp,
    });
  const callTool = createToolCaller({
    backend,
    serve: (req, auth, audience) => {
      req.auth = auth;
      return servers[audience](req);
    },
    verifyToken,
    appUrl: getPublicOrigin,
    afterAnswer,
  });
  return async (req) => {
    const call = await callTool(req);
    if (!call) return guard(mcp, verifyToken)(req);
    return guard(
      async () => call.response,
      async () => call.auth,
    )(req);
  };
}

export async function mcp(ctx: ActionCtx, req: Request) {
  const later: Promise<void>[] = [];
  const res = await mcpHandler(ctxBackend(ctx), (work) => void later.push(work()))(req);
  await Promise.all(later); // nothing runs once an HTTP action has answered
  return res;
}

export const work = (ctx: ActionCtx, req: Request) => createWorkHandler(ctxBackend(ctx))(req);
