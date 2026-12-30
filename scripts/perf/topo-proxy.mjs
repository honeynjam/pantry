// Puts the distances of a real install in front of a local `next start` and local Convex (docs/internal/IMPROVEMENTS.md).
// slow-proxy.mjs gives everything the same delay. On a real install a file from the CDN is near, a page made by a
// server function is further, and the sign-in check can cross an ocean twice.
//
//   node scripts/perf/topo-proxy.mjs split --web 3340:3341 --convex 3380:3370 [--direct-sign-in]
//
//   near    the person, the server functions and Convex in one region: what a new install gets in the US
//   split   functions in Washington, Convex and the person in Europe (measured on a live install, 29 Dec 2026)
//   far     functions and Convex together, the person on another continent
//
// Ready-made pages count as `page`, pages made per request as `server`: Next says which one it was.
// --direct-sign-in: sign-in requests go straight to Convex, as they do since PAN-61. Leave it out for older builds.
import { spawn } from "node:child_process";
import http from "node:http";
import { fileURLToPath } from "node:url";

/** Milliseconds from request to answer, and one way for the live connection. `near`, `far` and `direct` are estimates. */
const INSTALLS = {
  near: { file: 20, page: 25, server: 50, signIn: 80, direct: 50, live: 10 },
  split: { file: 47, page: 52, server: 163, signIn: 300, direct: 120, live: 34 },
  far: { file: 40, page: 45, server: 255, signIn: 285, direct: 255, live: 100 },
};

const args = process.argv.slice(2);
const pair = (name) =>
  args[args.indexOf(name) + 1]
    ?.match(/^(\d+):(\d+)$/)
    ?.slice(1)
    .map(Number);
const delays = INSTALLS[args[0]];
const web = pair("--web");
const convex = pair("--convex");
if (!delays || !web || !convex) {
  console.error(
    `Usage: node topo-proxy.mjs ${Object.keys(INSTALLS).join("|")} --web <listen>:<target> --convex <listen>:<target> [--direct-sign-in]`,
  );
  process.exit(1);
}

function delayOf(path, answer) {
  if (path.startsWith("/_next/static")) return delays.file;
  if (path.startsWith("/api/auth"))
    return args.includes("--direct-sign-in") ? delays.direct : delays.signIn;
  return answer.headers["x-nextjs-cache"] ? delays.page : delays.server;
}

const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
http
  .createServer((req, res) => {
    const started = performance.now();
    const up = http.request(
      {
        host: "127.0.0.1",
        port: web[1],
        path: req.url,
        method: req.method,
        headers: req.headers,
        agent,
      },
      (answer) => {
        // The local answer took a moment too: that's part of the delay, not on top of it.
        const wait = delayOf(req.url, answer) - (performance.now() - started);
        setTimeout(
          () => {
            if (res.destroyed) return answer.destroy();
            res.writeHead(answer.statusCode, answer.headers);
            answer.pipe(res);
          },
          Math.max(0, wait),
        );
      },
    );
    up.on("error", () => {
      if (!res.headersSent && !res.destroyed) res.writeHead(502).end();
    });
    res.on("close", () => {
      if (!res.writableFinished) up.destroy();
    });
    req.pipe(up);
  })
  .listen(web[0], () => console.log(`:${web[0]} → :${web[1]}, ${args[0]}`, delays));

const slowProxy = fileURLToPath(new URL("slow-proxy.mjs", import.meta.url));
const live = spawn(
  process.execPath,
  [slowProxy, "--ms", String(delays.live), `${convex[0]}:${convex[1]}`],
  { stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    live.kill();
    process.exit(0);
  });
