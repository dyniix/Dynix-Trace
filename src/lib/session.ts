import { logoutSession } from "./auth-api";

/**
 * Phase 6E - the browser session.
 *
 * The session is a server-side record referenced by an HttpOnly cookie. There
 * is nothing to store in `localStorage`/`sessionStorage`; this module only
 * wraps the two calls the application needs.
 */

export async function endSession(): Promise<void> {
  try {
    await logoutSession();
  } catch {
    // The cookie is cleared by the server; if it is unreachable the local UI
    // still leaves the authenticated screen, and the next request re-checks.
  }
}

export { fetchSession } from "./auth-api";
export type { SessionUser } from "./auth-api";
