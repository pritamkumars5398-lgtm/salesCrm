/**
 * Drop-in stand-in for `next/server`'s NextResponse, so ported App Router
 * handlers keep compiling and return Web Fetch Response objects.
 */
type CookieOpts = {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none" | boolean;
  path?: string;
  maxAge?: number;
  expires?: Date;
};

function serializeCookie(name: string, value: string, opts: CookieOpts = {}): string {
  let out = `${name}=${encodeURIComponent(value)}`;
  if (opts.maxAge !== undefined) out += `; Max-Age=${Math.max(0, Math.floor(opts.maxAge))}`;
  if (opts.expires) out += `; Expires=${opts.expires.toUTCString()}`;
  if (opts.path) out += `; Path=${opts.path}`;
  if (opts.httpOnly) out += "; HttpOnly";
  if (opts.secure) out += "; Secure";
  if (opts.sameSite === true) out += "; SameSite=Strict";
  else if (typeof opts.sameSite === "string") {
    out += `; SameSite=${opts.sameSite.charAt(0).toUpperCase()}${opts.sameSite.slice(1)}`;
  }
  return out;
}

export class NextResponse extends Response {
  private readonly pendingCookies: string[] = [];

  constructor(body?: BodyInit | null, init?: ResponseInit) {
    super(body, init);
  }

  get cookies() {
    return {
      set: (name: string, value: string, opts?: CookieOpts) => {
        this.pendingCookies.push(serializeCookie(name, value, opts));
      },
    };
  }

  /** Cookies queued via `.cookies.set`, applied when piping to Express. */
  getSetCookie(): string[] {
    return this.pendingCookies;
  }

  static json(data: unknown, init: ResponseInit = {}): NextResponse {
    const headers = new Headers(init.headers);
    if (!headers.has("content-type")) headers.set("content-type", "application/json; charset=utf-8");
    return new NextResponse(JSON.stringify(data), { ...init, headers });
  }

  static redirect(url: string | URL, status = 307): NextResponse {
    return new NextResponse(null, { status, headers: { Location: String(url) } });
  }

  static next(): NextResponse {
    return new NextResponse(null, { status: 200 });
  }
}
