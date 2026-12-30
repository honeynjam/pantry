// MCP tool definitions (zod schemas + handlers that call Convex) and the MCP OAuth endpoints,
// used by apps/web (/api/mcp, /api/oauth/*, /.well-known/*).
export { createVerifyToken, type PantryAuthExtra } from "./auth";
export { convexBackend, type Backend } from "./backend";
export { createToolCaller } from "./call";
export {
  authorizationServerMetadata,
  createOAuthHandlers,
  OAUTH_PATHS,
  protectedResourceMetadata,
  type OAuthHandlers,
} from "./oauth";
export {
  CHEF_INSTRUCTIONS,
  registerTools,
  schemas,
  SERVER_INSTRUCTIONS,
  tools,
  type Audience,
  type ToolName,
} from "./tools";
export { createWorkHandler, WORK_PATH } from "./work";
