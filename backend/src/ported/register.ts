// Auto-mount App Router-style route.ts handlers under /api.
// Sources: modules/<feature>/http and leftover ported routes (seed, upload).
// Static path segments are registered before :param segments.
import { Router } from "express";
import { readdirSync, statSync, existsSync } from "fs";
import path from "path";
import { mountWebHandler } from "@/shared/http/mount-web-handler";
import { logger } from "@/shared/logger/logger";

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;

function walk(dir: string, base = ""): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "register.ts" || name === "register.js") continue;
    if (name.endsWith(".ts") && name !== "route.ts" && !name.endsWith("route.js")) continue;
    const full = path.join(dir, name);
    const rel = path.join(base, name);
    if (statSync(full).isDirectory()) out.push(...walk(full, rel));
    else if (name === "route.ts" || name === "route.js") out.push(rel);
  }
  return out;
}

function toExpressPath(relRouteFile: string): string {
  const without = relRouteFile.replace(/\\/g, "/").replace(/\/route\.(ts|js)$/, "");
  const parts = without.split("/").filter(Boolean).map((seg) => {
    const m = /^\[(.+)\]$/.exec(seg);
    return m ? `:${m[1]}` : seg;
  });
  return "/" + parts.join("/");
}

function routePriority(expressPath: string): [number, number, string] {
  const parts = expressPath.split("/").filter(Boolean);
  const params = parts.filter((p) => p.startsWith(":")).length;
  return [params, -parts.length, expressPath];
}

type Mount = { abs: string; mountPath: string };

function collectFromHttpRoot(httpRoot: string): Mount[] {
  const mounts: Mount[] = [];
  for (const rel of walk(httpRoot)) {
    mounts.push({ abs: path.join(httpRoot, rel), mountPath: toExpressPath(rel) });
  }
  return mounts;
}

export function createPortedRouter(): Router {
  const router = Router();
  const mounts: Mount[] = [];

  const modulesDir = path.join(__dirname, "..", "modules");
  if (existsSync(modulesDir)) {
    for (const feature of readdirSync(modulesDir)) {
      mounts.push(...collectFromHttpRoot(path.join(modulesDir, feature, "http")));
    }
  }
  mounts.push(...collectFromHttpRoot(__dirname));

  mounts.sort((a, b) => {
    const pa = routePriority(a.mountPath);
    const pb = routePriority(b.mountPath);
    return pa[0] - pb[0] || pa[1] - pb[1] || pa[2].localeCompare(pb[2]);
  });

  let mounted = 0;
  const seen = new Set<string>();
  for (const { abs, mountPath } of mounts) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(abs) as Record<string, unknown>;
    for (const method of HTTP_METHODS) {
      const handler = mod[method];
      if (typeof handler !== "function") continue;
      const key = `${method} ${mountPath}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const verb = method.toLowerCase() as "get" | "post" | "put" | "patch" | "delete" | "head" | "options";
      router[verb](mountPath, mountWebHandler(handler as Parameters<typeof mountWebHandler>[0]));
      mounted++;
    }
  }

  logger.info(`Mounted ${mounted} handlers from feature modules + ported leftovers`);
  return router;
}
