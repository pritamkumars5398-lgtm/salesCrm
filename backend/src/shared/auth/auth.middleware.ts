import type { Request, RequestHandler } from "express";
import { UnauthorizedError } from "@/shared/errors/app-error";
import { SESSION_EXPIRED_ERROR } from "./session-messages";
import { SESSION_COOKIE } from "./session";
import { assertSuperadmin, userFromSessionToken, type SessionUser } from "./access";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by `requireAuth`. */
      user?: SessionUser;
    }
  }
}

/** Rejects the request with 401 unless it carries a valid, unrevoked session cookie. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const user = await userFromSessionToken(req.cookies?.[SESSION_COOKIE]);
  if (!user) throw new UnauthorizedError(SESSION_EXPIRED_ERROR);
  req.user = user;
  next();
};

export const requireSuperadmin: RequestHandler = async (req, res, next) => {
  await requireAuth(req, res, () => {
    assertSuperadmin(req.user!);
    next();
  });
};

/** The signed-in user in a handler mounted behind `requireAuth`. */
export function currentUser(req: Request): SessionUser {
  if (!req.user) throw new UnauthorizedError(SESSION_EXPIRED_ERROR);
  return req.user;
}
