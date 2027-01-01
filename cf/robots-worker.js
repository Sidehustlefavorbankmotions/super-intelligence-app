import app from "./worker-with-site.js";
import { handleRobotsApi, robotsPortalHtml, robotsManifest, robotsServiceWorker } from "./robots.js";

const pageHeaders = {
  "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
  "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY"
};
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }
});

async function existingSession(request, env, ctx) {
  const url = new URL(request.url);
  const authRequest = new Request(new URL("/api/me", url.origin), {
    method: "GET",
    headers: { "cookie": request.headers.get("cookie") || "", "accept": "application/json" }
  });
  const response = await app.fetch(authRequest, env, ctx);
  const result = await response.json().catch(() => ({}));
  return result && result.user && result.user.email ? result.user : null;
}
function isAdmin(env, email) {
  return String(env.ADMIN_EMAILS || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean).includes(String(email || "").toLowerCase());
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/robots") return Response.redirect(new URL("/robots/", url), 308);
    if (url.pathname === "/robots/") return new Response(robotsPortalHtml, { headers: pageHeaders });
    if (url.pathname === "/robots/manifest.webmanifest") return new Response(robotsManifest, {
      headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" }
    });
    if (url.pathname === "/robots/sw.js") return new Response(robotsServiceWorker, {
      headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-cache", "service-worker-allowed": "/robots/" }
    });
    if (url.pathname.startsWith("/api/robots/")) {
      if (request.method === "POST") {
        const origin = request.headers.get("origin");
        if (origin && new URL(origin).host !== url.host) return json({ error: "Blocked request origin." }, 403);
      }
      const user = await existingSession(request, env, ctx);
      if (!user) return json({ error: "Please sign in to your existing Super Intelligence account." }, 401);
      return handleRobotsApi(request, env, user, isAdmin(env, user.email));
    }
    return app.fetch(request, env, ctx);
  },
  async scheduled(event, env, ctx) {
    if (typeof app.scheduled === "function") return app.scheduled(event, env, ctx);
  }
};
