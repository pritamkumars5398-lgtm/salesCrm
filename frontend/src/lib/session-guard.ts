/**
 * When any API call comes back 401 the server session is gone (expired,
 * password changed, signed out elsewhere). Send the user to the login page
 * once instead of leaving every screen half-broken. A "Workspace not found"
 * means the open workspace was deleted or the user lost access to it.
 */
import { SESSION_EXPIRED_ERROR } from "@/lib/session-messages";

if (typeof window !== "undefined" && !(window as unknown as { __sessionGuard__?: boolean }).__sessionGuard__) {
  (window as unknown as { __sessionGuard__?: boolean }).__sessionGuard__ = true;
  const originalFetch = window.fetch;
  let redirecting = false;

  const PUBLIC_PAGES = new Set(["/", "/login", "/request-access", "/request-setup", "/signup", "/privacy", "/terms"]);
  const PUBLIC_API_RE = /^\/api\/(auth\/|pricing\/config$|contact$)/;

  window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
    const response = await originalFetch(input, init);
    if ((response.status === 401 || response.status === 404) && !redirecting) {
      const url = typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
      const path = url.startsWith("http") ? new URL(url).pathname : url;
      if (path.startsWith("/api/") && !PUBLIC_API_RE.test(path)) {
        if (response.status === 401) {
          // Only our own login check means "signed out" - not a 401 some outside
          // service (WhatsApp, email, a voice provider) sent back through a route.
          const body = await response.clone().json().catch(() => null);
          if (body?.error === SESSION_EXPIRED_ERROR) {
            localStorage.removeItem("sa_user");
            if (!PUBLIC_PAGES.has(window.location.pathname)) {
              redirecting = true;
              window.location.replace("/?session=expired");
            }
          }
        } else {
          // Access to the open workspace was removed (or it was deleted) - reload into one the user can open.
          const body = await response.clone().json().catch(() => null);
          if (body?.error === "Workspace not found." && !window.location.pathname.endsWith("/default")) {
            redirecting = true;
            window.location.replace("/dashboard/default");
          }
        }
      }
    }
    return response;
  };
}

