// Adds network delay to local servers, HTTP and WebSocket alike (docs/internal/IMPROVEMENTS.md). On localhost a round
// trip is free, which hides requests that wait for each other; the browser's own throttling skips WebSockets.
//
//   node scripts/perf/slow-proxy.mjs --ms 40 3340:3341 3380:3370 3381:3371
//
// Each pair is listen:target. --ms is one way, so 40 adds 80 ms to every round trip.
import { connect, createServer } from "node:net";

const args = process.argv.slice(2);
const msAt = args.indexOf("--ms");
const delay = msAt === -1 ? 40 : Number(args[msAt + 1]);
const pairs = args.filter((arg) => /^\d+:\d+$/.test(arg)).map((arg) => arg.split(":").map(Number));
if (!Number.isFinite(delay) || pairs.length === 0) {
  console.error("Usage: node slow-proxy.mjs --ms <one-way ms> <listen>:<target> …");
  process.exit(1);
}

/** Passes everything on `delay` ms late, in order. */
function pipeLate(from, to) {
  from.on("data", (chunk) => setTimeout(() => to.writable && to.write(chunk), delay));
  from.on("end", () => setTimeout(() => to.end(), delay));
  from.on("error", () => to.destroy());
  from.on("close", () => setTimeout(() => to.destroy(), delay));
}

for (const [listen, target] of pairs) {
  createServer((client) => {
    client.setNoDelay(true);
    const server = connect(target, "127.0.0.1");
    server.setNoDelay(true);
    pipeLate(client, server);
    pipeLate(server, client);
  }).listen(listen, () => console.log(`:${listen} → :${target}, ${delay} ms each way`));
}
