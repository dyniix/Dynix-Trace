import { AppError } from "../errors.ts";
import { OAUTH_HTTP_TIMEOUT_MS, formBody, oauthError } from "./oauth.ts";

/**
 * Phase 6C - GitHub OAuth.
 *
 * GitHub is a plain OAuth 2.0 provider (no OIDC, no PKCE). The authorization
 * code is exchanged server-side, the identity is read from the GitHub API with
 * the short-lived access token, and the numeric account id is the stable
 * provider identity. The token is discarded once the profile has been read.
 */

export const GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
export const GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token";
export const GITHUB_API_URL = "https://api.github.com";
export const GITHUB_SCOPES = "read:user user:email";
const USER_AGENT = "dynix-trace-auth";

export type GitHubConfig = {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
};

export type GitHubIdentity = {
  subject: string;
  email: string | null;
  emailVerified: boolean;
  login: string;
  name: string | null;
  avatarUrl: string | null;
};

export function isGitHubConfigured(config: GitHubConfig | null): config is GitHubConfig {
  return (
    config !== null &&
    config.clientId.length > 0 &&
    config.clientSecret.length > 0 &&
    config.callbackUrl.length > 0
  );
}

export function buildGitHubAuthorizationUrl(
  config: GitHubConfig,
  state: string,
): string {
  const url = new URL(GITHUB_AUTHORIZE_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.callbackUrl);
  url.searchParams.set("scope", GITHUB_SCOPES);
  url.searchParams.set("state", state);
  url.searchParams.set("allow_signup", "true");
  return url.toString();
}

export async function exchangeGitHubCode(
  config: GitHubConfig,
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  let response: Response;
  try {
    response = await fetchImpl(GITHUB_TOKEN_URL, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
        "user-agent": USER_AGENT,
      },
      body: formBody({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        redirect_uri: config.callbackUrl,
      }).toString(),
      signal: AbortSignal.timeout(OAUTH_HTTP_TIMEOUT_MS),
    });
  } catch {
    throw oauthError("Could not reach GitHub to finish sign-in.");
  }
  if (!response.ok) {
    throw oauthError("GitHub rejected the sign-in attempt.");
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw oauthError("GitHub returned an unreadable response.");
  }
  const record = typeof payload === "object" && payload !== null
    ? (payload as Record<string, unknown>)
    : {};
  if (typeof record.error === "string" && record.error.length > 0) {
    throw oauthError("GitHub rejected the sign-in attempt.");
  }
  const token = record.access_token;
  if (typeof token !== "string" || token.length === 0) {
    throw oauthError("GitHub did not return an access token.");
  }
  return token;
}

async function githubGet(
  path: string,
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchImpl(`${GITHUB_API_URL}${path}`, {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${accessToken}`,
        "x-github-api-version": "2022-11-28",
        "user-agent": USER_AGENT,
      },
      signal: AbortSignal.timeout(OAUTH_HTTP_TIMEOUT_MS),
    });
  } catch {
    throw oauthError("Could not read the GitHub profile.");
  }
  if (!response.ok) {
    throw oauthError("Could not read the GitHub profile.");
  }
  try {
    return await response.json();
  } catch {
    throw oauthError("GitHub returned an unreadable profile.");
  }
}

/**
 * Reads the stable numeric account id and, when GitHub exposes it, a verified
 * primary email address. A profile `email` field alone is never treated as
 * verified: only the `/user/emails` response carries verification status.
 */
export async function fetchGitHubIdentity(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GitHubIdentity> {
  const profile = await githubGet("/user", accessToken, fetchImpl);
  if (typeof profile !== "object" || profile === null) {
    throw oauthError("GitHub returned an unreadable profile.");
  }
  const record = profile as Record<string, unknown>;
  const rawId = record.id;
  const subject =
    typeof rawId === "number" ? String(rawId) : typeof rawId === "string" ? rawId : "";
  if (subject.length === 0) {
    throw oauthError("GitHub did not return a stable account identifier.");
  }
  const login = typeof record.login === "string" ? record.login : "";
  const name = typeof record.name === "string" && record.name.length > 0 ? record.name : null;
  const avatarUrl =
    typeof record.avatar_url === "string" && record.avatar_url.length > 0
      ? record.avatar_url
      : null;

  let email: string | null = null;
  let emailVerified = false;
  try {
    const emails = await githubGet("/user/emails", accessToken, fetchImpl);
    if (Array.isArray(emails)) {
      const verified = emails
        .filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null)
        .filter((entry) => entry.verified === true && typeof entry.email === "string")
        .map((entry) => ({
          email: entry.email as string,
          primary: entry.primary === true,
        }));
      const primary = verified.find((entry) => entry.primary);
      const chosen = primary ?? verified[0];
      if (chosen !== undefined) {
        email = chosen.email;
        emailVerified = true;
      }
    }
  } catch (error) {
    // An inaccessible email list is reported as "no verified email" rather
    // than being silently guessed from the public profile.
    if (!(error instanceof AppError)) throw error;
  }

  return { subject, email, emailVerified, login, name, avatarUrl };
}
