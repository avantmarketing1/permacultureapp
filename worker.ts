import { json, optionsResponse, type D1Database, type PagesContext } from "./functions/api/_utils";
import { onRequestPost as registerPost } from "./functions/api/auth/register";
import { onRequestPost as loginPost } from "./functions/api/auth/login";
import { onRequestPost as logoutPost } from "./functions/api/auth/logout";
import { onRequestGet as meGet } from "./functions/api/auth/me";
import { onRequestGet as farmGet, onRequestPut as farmPut } from "./functions/api/farm";

export interface WorkerEnv {
  DB?: D1Database;
  ASSETS: { fetch(request: Request | string): Promise<Response> };
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    // 1. Handle API routes under /app/api/* (or /api/* when accessed directly)
    if (url.pathname.startsWith("/app/api/") || url.pathname.startsWith("/api/")) {
      if (method === "OPTIONS") return optionsResponse();
      const apiPath = url.pathname.replace(/^\/app\/api\//, "/api/").replace(/\/+$/, "");
      const ctx: PagesContext = { request, env };

      if (apiPath === "/api/auth/register" && method === "POST") return registerPost(ctx);
      if (apiPath === "/api/auth/login" && method === "POST") return loginPost(ctx);
      if (apiPath === "/api/auth/logout" && method === "POST") return logoutPost(ctx);
      if (apiPath === "/api/auth/me" && method === "GET") return meGet(ctx);
      if (apiPath === "/api/farm" && method === "GET") return farmGet(ctx);
      if (apiPath === "/api/farm" && method === "PUT") return farmPut(ctx);

      return json({ error: `Not found: ${method} ${apiPath}` }, 404);
    }

    // 2. Redirect bare root "/" to "/app" when visiting worker URL directly
    if (url.pathname === "/") {
      return Response.redirect(new URL("/app", url.origin).toString(), 302);
    }

    // 3. Strip "/app" prefix so Next.js static export in ./out is served at /app/*
    let assetPath = url.pathname;
    if (assetPath === "/app") {
      assetPath = "/";
    } else if (assetPath.startsWith("/app/")) {
      assetPath = assetPath.slice(4) || "/";
    }

    const assetUrl = new URL(assetPath + url.search, url.origin);
    let res = await env.ASSETS.fetch(new Request(assetUrl.toString(), request));

    // Clean URL fallback for static export (e.g. /app/map -> /map.html)
    if (res.status === 404 && !assetPath.includes(".")) {
      const htmlUrl = new URL(assetPath.replace(/\/+$/, "") + ".html" + url.search, url.origin);
      const htmlRes = await env.ASSETS.fetch(new Request(htmlUrl.toString(), request));
      if (htmlRes.status !== 404) res = htmlRes;
    }

    return res;
  },
};
