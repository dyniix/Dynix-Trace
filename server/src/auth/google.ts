import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { AppError } from "../errors.ts";
import { OAUTH_HTTP_TIMEOUT_MS, formBody, oauthError } from "./oauth.ts";

/**
 * Phase 6B - Google OpenID Connect.
 *
 * Authorization Code + PKCE (S256) + nonce. The ID token is verified against
 * Google's published JWKS with `jose`; the signature, issuer, audience and
 * expiry are checked, and the nonce must match the one stored with the state.
 * The client secret never leaves the server.
 */

export const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
export const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export type GoogleConfig = {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
};

export type GoogleClaims = {
  subject: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
};

export type GoogleIdTokenVerifier = (idToken: string, nonce: string | null) => Promise<GoogleClaims>;

export function isGoogleConfigured(config: GoogleConfig | null): config is GoogleConfig {
  return (
    config !== null &&
    config.clientId.length > 0 &&
    config.clientSecret.length > 0 &&
    config.callbackUrl.length > 0
  );
}

export function buildGoogleAuthorizationUrl(
  config: GoogleConfig,
  input: { state: string; nonce: string; codeChallenge: string },
): string {
  const url = new URL(GOOGLE_AUTHORIZE_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.callbackUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", input.state);
  url.searchParams.set("nonce", input.nonce);
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export async function exchangeGoogleCode(
  config: GoogleConfig,
  input: { code: string; codeVerifier: string },
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  let response: Response;
  try {
    response = await fetchImpl(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: formBody({
        grant_type: "authorization_code",
        code: input.code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.callbackUrl,
        code_verifier: input.codeVerifier,
      }).toString(),
      signal: AbortSignal.timeout(OAUTH_HTTP_TIMEOUT_MS),
    });
  } catch {
    throw oauthError("Could not reach Google to finish sign-in.");
  }
  if (!response.ok) {
    throw oauthError("Google rejected the sign-in attempt.");
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw oauthError("Google returned an unreadable response.");
  }
  const idToken =
    typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>).id_token
      : undefined;
  if (typeof idToken !== "string" || idToken.length === 0) {
    throw oauthError("Google did not return an identity token.");
  }
  return idToken;
}

/**
 * The production verifier. `jose` fetches and caches Google's signing keys and
 * rejects a token whose signature, issuer, audience or expiry does not match.
 */
export function createGoogleIdTokenVerifier(config: GoogleConfig): GoogleIdTokenVerifier {
  const jwks = createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));
  return async (idToken: string, nonce: string | null): Promise<GoogleClaims> => {
    let payload: JWTPayload;
    try {
      const verified = await jwtVerify(idToken, jwks, {
        issuer: GOOGLE_ISSUERS,
        audience: config.clientId,
        clockTolerance: 60,
      });
      payload = verified.payload;
    } catch {
      throw new AppError("OAUTH_INVALID_ID_TOKEN", 401, "The Google identity token is not valid.");
    }

    if (nonce !== null && payload.nonce !== nonce) {
      throw new AppError("OAUTH_INVALID_ID_TOKEN", 401, "The Google identity token is not valid.");
    }
    const subject = typeof payload.sub === "string" ? payload.sub : "";
    const email = typeof payload.email === "string" ? payload.email : "";
    // Google states this as a boolean in the ID token; a string is accepted
    // only for the documented claim format.
    const emailVerified = payload.email_verified === true || payload.email_verified === "true";
    if (subject.length === 0 || email.length === 0 || !emailVerified) {
      throw new AppError(
        "OAUTH_EMAIL_UNVERIFIED",
        403,
        "Google did not confirm a verified email address for this account.",
      );
    }
    return {
      subject,
      email,
      emailVerified: true,
      name: typeof payload.name === "string" ? payload.name : null,
      picture: typeof payload.picture === "string" ? payload.picture : null,
    };
  };
}
