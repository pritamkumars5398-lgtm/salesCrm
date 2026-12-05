import { Router } from "express";
import { requireAuth } from "@/shared/auth/auth.middleware";
import type { AuthController } from "./auth.controller";

/** Mounted at /api/auth. login/signup/logout/request-access are public. */
export function authRoutes(c: AuthController): Router {
  const r = Router();
  r.post("/login", c.login);
  r.post("/signup", c.signup);
  r.post("/logout", c.logout);
  r.post("/request-access", c.requestAccess);

  r.get("/me", requireAuth, c.me);
  r.put("/me", requireAuth, c.rename);
  r.post("/password", requireAuth, c.changePassword);
  return r;
}
