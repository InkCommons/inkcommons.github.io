// Static server for local work and the CI checks. Serves the repository
// root on 127.0.0.1 the way `python3 -m http.server` did: index.html for
// directories, a redirect when the trailing slash is missing, no caching.
// Usage: bun tools/serve.ts [port]
import { realpathSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";

const root = realpathSync(resolve(import.meta.dir, ".."));
const port = Number(process.argv[2] ?? 8000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`invalid port: ${process.argv[2]}`);
  process.exit(2);
}

function notFound(): Response {
  return new Response("Not found\n", { status: 404 });
}

const server = Bun.serve({
  hostname: "127.0.0.1",
  port,
  fetch(request) {
    const url = new URL(request.url);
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
  },
});

console.log(`Serving ${root} at http://${server.hostname}:${server.port}/`);
