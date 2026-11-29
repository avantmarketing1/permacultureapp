import { json, optionsResponse, type Env, type PagesContext } from "./functions/api/_utils";
import { onRequestPost as registerPost } from "./functions/api/auth/register";
import { onRequestPost as loginPost } from "./functions/api/auth/login";
import { onRequestPost as logoutPost } from "./functions/api/auth/logout";
import { onRequestGet as meGet } from "./functions/api/auth/me";
import { onRequestPost as forgotPost } from "./functions/api/auth/forgot";
import { onRequestPost as resetPost } from "./functions/api/auth/reset";
import { onRequestPost as changePasswordPost } from "./functions/api/auth/change-password";
import { onRequestGet as farmGet, onRequestPut as farmPut } from "./functions/api/farm";
import { onRequestSharedProperty, onRequestSpatialLot } from "./functions/api/spatial";

export interface WorkerEnv extends Env {
  ASSETS: { fetch(request: Request | string): Promise<Response> };
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    // 1. Handle API routes under /permaculture/app/api/* (or /api/* when accessed directly)
    if (url.pathname.startsWith("/permaculture/app/api/") || url.pathname.startsWith("/api/")) {
      if (method === "OPTIONS") return optionsResponse();
      const apiPath = url.pathname.replace(/^\/permaculture\/app\/api\//, "/api/").replace(/\/+$/, "");
      const ctx: PagesContext = { request, env };

      if (apiPath === "/api/auth/register" && method === "POST") return registerPost(ctx);
      if (apiPath === "/api/auth/login" && method === "POST") return loginPost(ctx);
      if (apiPath === "/api/auth/logout" && method === "POST") return logoutPost(ctx);
      if (apiPath === "/api/auth/me" && method === "GET") return meGet(ctx);
      if (apiPath === "/api/auth/forgot" && method === "POST") return forgotPost(ctx);
      if (apiPath === "/api/auth/reset" && method === "POST") return resetPost(ctx);
      if (apiPath === "/api/auth/change-password" && method === "POST") return changePasswordPost(ctx);
      if (apiPath === "/api/farm" && method === "GET") return farmGet(ctx);
      if (apiPath === "/api/farm" && method === "PUT") return farmPut(ctx);
      if (apiPath === "/api/spatial/lot" && method === "GET") return onRequestSpatialLot(ctx);
      if (apiPath === "/api/shared-property" && method === "GET") return onRequestSharedProperty(ctx);

      return json({ error: `Not found: ${method} ${apiPath}` }, 404);
    }

    // 2. Redirect bare root "/" to "/permaculture/app" when visiting worker URL directly
    if (url.pathname === "/") {
      return Response.redirect(new URL("/permaculture/app", url.origin).toString(), 302);
    }

    // 3. Strip "/permaculture/app" prefix so Next.js static export in ./out is served at /permaculture/app/*
    const basePath = "/permaculture/app";
    let assetPath = url.pathname;
    if (assetPath === basePath) {
      assetPath = "/";
    } else if (assetPath.startsWith(`${basePath}/`)) {
      assetPath = assetPath.slice(basePath.length) || "/";
    }

    const assetUrl = new URL(assetPath + url.search, url.origin);
    let res = await env.ASSETS.fetch(new Request(assetUrl.toString(), request));

    // Clean URL fallback for static export (e.g. /permaculture/app/map -> /map.html)
    if (res.status === 404 && !assetPath.includes(".")) {
      const htmlUrl = new URL(assetPath.replace(/\/+$/, "") + ".html" + url.search, url.origin);
      const htmlRes = await env.ASSETS.fetch(new Request(htmlUrl.toString(), request));
      if (htmlRes.status !== 404) res = htmlRes;
    }

    return res;
  },
};
