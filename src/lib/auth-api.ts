import { SCANNER_API_URL } from "./scanner-api";

/**
 * Phase 6E - the browser side of the authentication API.
 *
 * The server is the only authority: every call runs with `credentials:
 * "include"`, so the HttpOnly session cookie travels with the request and no
 * token is ever stored in JavaScript-accessible storage.
 */

export type SessionUser = {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  createdAt: string;
};

export type ProvidersStatus = {
  google: boolean;
  github: boolean;
  email: true;
  emailDelivery: "none" | "file" | "smtp";
};

export class AuthApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = "AuthApiError";
    this.code = code;
    this.status = status;
  }

  get serviceUnavailable(): boolean {
    return this.code === "AUTH_SERVICE_UNAVAILABLE";
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

async function request<T>(
  path: string,
  init: RequestInit,
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(`${SCANNER_API_URL}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        accept: "application/json",
        ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  } catch {
    throw new AuthApiError(
      "AUTH_SERVICE_UNAVAILABLE",
      0,
      "The authentication service is not reachable. Start the DYNIX TRACE backend and try again.",
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errorBody =
      typeof payload === "object" && payload !== null
        ? (payload as { error?: { code?: unknown; message?: unknown } }).error
        : undefined;
    const code = typeof errorBody?.code === "string" ? errorBody.code : "REQUEST_FAILED";
    const message =
      typeof errorBody?.message === "string" && errorBody.message.length > 0
        ? errorBody.message
        : "The request could not be completed.";
    throw new AuthApiError(code, response.status, message);
  }
  return payload as T;
}

export async function fetchSession(fetchImpl?: FetchLike): Promise<SessionUser | null> {
  try {
    const body = await request<{ user: SessionUser }>("/api/auth/me", { method: "GET" }, fetchImpl);
    return body.user;
  } catch (error) {
    if (error instanceof AuthApiError && error.status === 401) return null;
    throw error;
  }
}

export async function loginWithPassword(
  email: string,
  password: string,
  fetchImpl?: FetchLike,
): Promise<SessionUser> {
  const body = await request<{ user: SessionUser }>(
    "/api/auth/login",
    { method: "POST", body: JSON.stringify({ email, password }) },
    fetchImpl,
  );
  return body.user;
}

export async function registerAccount(
  email: string,
  password: string,
  fetchImpl?: FetchLike,
): Promise<SessionUser> {
  const body = await request<{ user: SessionUser }>(
    "/api/auth/register",
    { method: "POST", body: JSON.stringify({ email, password }) },
    fetchImpl,
  );
  return body.user;
}

export async function logoutSession(fetchImpl?: FetchLike): Promise<void> {
  await request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }, fetchImpl);
}

export async function requestPasswordReset(
  email: string,
  fetchImpl?: FetchLike,
): Promise<{ emailDelivered: boolean }> {
  return request<{ status: string; emailDelivered: boolean }>(
    "/api/auth/password/forgot",
    { method: "POST", body: JSON.stringify({ email }) },
    fetchImpl,
  );
}

export async function submitPasswordReset(
  token: string,
  password: string,
  fetchImpl?: FetchLike,
): Promise<void> {
  await request<{ ok: boolean }>(
    "/api/auth/password/reset",
    { method: "POST", body: JSON.stringify({ token, password }) },
    fetchImpl,
  );
}

export async function fetchProviders(fetchImpl?: FetchLike): Promise<ProvidersStatus> {
  return request<ProvidersStatus>("/api/auth/providers", { method: "GET" }, fetchImpl);
}

export function oauthStartUrl(provider: "google" | "github"): string {
  return `${SCANNER_API_URL}/api/auth/${provider}/start`;
}

export const AUTH_ERROR_MESSAGES: Record<string, string> = {
  access_denied: "Sign-in was cancelled.",
  oauth_not_configured: "That sign-in provider is not configured on this server.",
  oauth_invalid_state: "The sign-in request could not be verified. Try again.",
  oauth_failed: "The provider could not complete the sign-in.",
  oauth_invalid_id_token: "The provider returned an identity that could not be verified.",
  oauth_email_unverified: "The provider did not confirm a verified email address.",
  oauth_email_unavailable:
    "GitHub did not provide a verified email address. Make a verified email primary and try again.",
  account_link_required:
    "An account with this email already exists, but the provider email could not be verified. Sign in with your password instead.",
  invalid_callback: "The sign-in callback was not valid. Try again.",
  server_error: "The sign-in could not be completed. Try again.",
};

export function describeAuthError(code: string | null): string | null {
  if (code === null) return null;
  return AUTH_ERROR_MESSAGES[code] ?? "The sign-in could not be completed.";
}
