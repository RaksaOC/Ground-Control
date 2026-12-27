/* The window's pages are served under app://gc/, from one folder and with a strict content policy. */
import { net, protocol } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Must run before the app is ready. */
export const claimScheme = () => protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
export function servePages(UI: string) {
  const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
  protocol.handle("app", async (req) => {
    const u = new URL(req.url), f = path.normalize(path.join(UI, decodeURIComponent(u.pathname)));
    if (u.host !== "gc" || !f.startsWith(UI + path.sep)) return new Response("", { status: 404 });
    try { const r = await net.fetch(pathToFileURL(f).href), h = new Headers(r.headers); h.set("content-security-policy", CSP); h.set("cache-control", "no-store"); return new Response(r.body, { status: r.status, headers: h }); } catch { return new Response("", { status: 404 }); }
  });
}
