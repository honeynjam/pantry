import { ConvexHttpClient } from "convex/browser";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";

/**
 * The slice of Convex the tools and the OAuth endpoints use. In the app it's a ConvexHttpClient; tests pass a fake. No
 * auth is set on the client: every MCP function takes the caller's token as an argument and checks
 * it itself, so one client can serve every request.
 */
export type Backend = {
  query<F extends FunctionReference<"query">>(
    fn: F,
    args: FunctionArgs<F>,
  ): Promise<FunctionReturnType<F>>;
  mutation<F extends FunctionReference<"mutation">>(
    fn: F,
    args: FunctionArgs<F>,
  ): Promise<FunctionReturnType<F>>;
  action<F extends FunctionReference<"action">>(
    fn: F,
    args: FunctionArgs<F>,
  ): Promise<FunctionReturnType<F>>;
};

/** What a tool gets of it. */
export type ToolBackend = Pick<Backend, "query" | "mutation">;

/** The code of an error our functions raise on purpose (a ConvexError), else null. */
export function errorCode(err: unknown): string | null {
  const code = (err as { data?: { code?: unknown } | null } | null)?.data?.code;
  return typeof code === "string" ? code : null;
}

/**
 * Runs a write again when it lost to others, which Convex only says after a few tries of its own, like when an agent
 * files 60 issues in one space at once. Nothing was written then.
 */
export async function again<T>(write: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await write();
    } catch (err) {
      if (tries === 5 || !String(err).includes("OptimisticConcurrencyControlFailure")) throw err;
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 200 * 2 ** tries));
    }
  }
}

export function convexBackend(convexUrl: string): Backend {
  const client = new ConvexHttpClient(convexUrl);
  return {
    query: (fn, args) => client.query(fn, args),
    // The client's queue would make every agent on this server wait for the others' writes.
    mutation: (fn, args) => again(() => client.mutation(fn, args, { skipQueue: true })),
    action: (fn, args) => client.action(fn, args),
  };
}
