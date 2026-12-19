// Static server for local work and the CI checks. Serves the repository
// root on 127.0.0.1 the way `python3 -m http.server` did: index.html for
// directories, a redirect when the trailing slash is missing, no caching.
//
// Usage: bun tools/serve.ts [port] [--token TOKEN] [--port-file FILE]
//
// Port 0 asks the system for a free port. The chosen port is printed and,
// with --port-file, written to FILE once the server listens. With --token,
// GET /__check-token answers TOKEN, so a check can make sure that the server
// on the port is the one it started and not another branch's. A port already
// in use is an error: the server never shares a port.
import { realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";

const root = realpathSync(resolve(import.meta.dir, ".."));

let token = "";
let portFile = "";
const positional: string[] = [];
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if ((arg === "--token" || arg === "--port-file") && i + 1 < args.length) {
    if (arg === "--token") token = args[++i];
    else portFile = args[++i];
  } else if (arg.startsWith("--")) {
    console.error(`unknown or incomplete option: ${arg}`);
    process.exit(2);
  } else {
    positional.push(arg);
  }
}
const requested = Number(positional[0] ?? 8000);
if (positional.length > 1 || !Number.isInteger(requested) || requested < 0 || requested > 65535) {
  console.error(`invalid port: ${positional.join(" ")}`);
  process.exit(2);
}

function notFound(): Response {
  return new Response("Not found\n", { status: 404 });
}

function handle(request: Request): Response {
  const url = new URL(request.url);
  if (url.pathname === "/__check-token") {
    return token ? new Response(token, { headers: { "cache-control": "no-store" } }) : notFound();
  }
  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return new Response("Bad request\n", { status: 400 });
  }
  if (pathname.includes("\0")) return notFound();
  let path = resolve(join(root, pathname));
  if (path !== root && !path.startsWith(root + sep)) return notFound();
  let stat;
  try {
    stat = statSync(path);
  } catch {
    return notFound();
  }
  if (stat.isDirectory()) {
    if (!url.pathname.endsWith("/")) {
      return Response.redirect(`${url.pathname}/${url.search}`, 301);
    }
    path = join(path, "index.html");
    try {
      if (!statSync(path).isFile()) return notFound();
    } catch {
      return notFound();
    }
  } else if (!stat.isFile()) {
    return notFound();
  }
  return new Response(Bun.file(path));
}

let server: ReturnType<typeof Bun.serve>;
try {
  // reusePort stays off: two servers must never share a port.
  server = Bun.serve({ hostname: "127.0.0.1", port: requested, reusePort: false, fetch: handle });
} catch (error) {
  if ((error as { code?: string }).code === "EADDRINUSE") {
    console.error(`port ${requested} on 127.0.0.1 is already in use: another server, perhaps another branch's checks, is listening there. Stop it, choose another port, or unset CHECK_PORT so that the checks pick a free port.`);
  } else {
    console.error(`could not start the server on port ${requested}: ${(error as Error).message}`);
  }
  process.exit(3);
}

if (portFile) {
  // Written whole, then renamed, so that a reader never sees a partial port.
  writeFileSync(portFile + ".tmp", String(server.port));
  renameSync(portFile + ".tmp", portFile);
}
console.log(`Serving ${root} at http://${server.hostname}:${server.port}/`);
