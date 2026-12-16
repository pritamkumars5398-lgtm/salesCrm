import type { Request, Response } from "express";
import { currentUser } from "@/shared/auth/auth.middleware";
import { clearRateLimit, enforceRateLimit } from "@/shared/auth/rate-limit";
import { SESSION_COOKIE, sessionCookieOptions } from "@/shared/auth/session";
import { clientIp } from "@/shared/http/client-ip";
import { parseInput } from "@/shared/http/validate";
import { notifyAdminsOfAccessRequest } from "@/modules/admin/application/platform-admin-alert.service";
import type { AuthService } from "../application/auth.service";
import { changePasswordSchema, loginSchema, renameSchema, requestAccessSchema, signupSchema } from "./auth.schemas";

/** The old client-set flag cookie meant nothing; make sure it's gone. */
const LEGACY_FLAG_COOKIE = "sa_auth";

function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  res.clearCookie(LEGACY_FLAG_COOKIE, { path: "/" });
}

/** HTTP in, use case call, HTTP out. No business rules here. */
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  login = async (req: Request, res: Response) => {
    const { email, password } = parseInput(loginSchema, req.body);
    const limitKey = `login:${clientIp(req)}:${email}`;
    enforceRateLimit(limitKey);
    const { user, token } = await this.auth.login(email, password);
    clearRateLimit(limitKey);
    setSessionCookie(res, token);
    res.json(user);
  };

  signup = async (req: Request, res: Response) => {
    enforceRateLimit(`signup:${clientIp(req)}`);
    const input = parseInput(signupSchema, req.body);
    const { user, token } = await this.auth.signup(input);
    setSessionCookie(res, token);
    res.status(201).json(user);
  };

  logout = (_req: Request, res: Response) => {
    res.clearCookie(SESSION_COOKIE, { path: "/", httpOnly: true });
    res.clearCookie(LEGACY_FLAG_COOKIE, { path: "/" });
    res.json({ ok: true });
  };

  me = async (req: Request, res: Response) => {
    res.json(await this.auth.me(currentUser(req)));
  };

  rename = async (req: Request, res: Response) => {
    const { name } = parseInput(renameSchema, req.body);
    res.json({ name: await this.auth.rename(currentUser(req)._id, name) });
  };

  changePassword = async (req: Request, res: Response) => {
    const user = currentUser(req);
    enforceRateLimit(`password:${clientIp(req)}:${user._id}`);
    const { currentPassword, newPassword } = parseInput(changePasswordSchema, req.body);
    const token = await this.auth.changePassword(user._id, currentPassword, newPassword);
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
    res.json({ ok: true });
  };

  requestAccess = async (req: Request, res: Response) => {
    enforceRateLimit(`request-access:${clientIp(req)}`, "requests");
    const input = parseInput(requestAccessSchema, req.body);
    const result = await this.auth.requestAccess(input);

    // Inbox + email for superadmins — never block the requester if alert fails
    void notifyAdminsOfAccessRequest({
      ...input,
      requestId: result.requestId,
    }).catch((err) => console.error("[request-access] admin alert failed", err));

    res.status(201).json(result);
  };
}
