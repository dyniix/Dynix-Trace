import type { FastifyRequest } from "fastify";
import type { PublicUser } from "./repository.ts";
import type { AuthService } from "./service.ts";
import { readSessionToken } from "./session.ts";

/**
 * Phase 6E - session enforcement for the existing API.
 *
 * The backend already refuses every request that is not addressed to the
 * loopback interface. `AUTH_ENFORCE_SESSIONS` adds a second, independent
 * check: the request must also carry a live session. It defaults to `true` in
 * production and `false` for the local desktop workflow, where the scanner is
 * driven from the same machine.
 */

declare module "fastify" {
  interface FastifyRequest {
    authUser?: PublicUser;
  }
}

const ALWAYS_PUBLIC_PREFIXES = ["/api/auth", "/api/health"];

export function isPublicPath(url: string): boolean {
  const path = url.split("?")[0];
  return ALWAYS_PUBLIC_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`),
  );
}

export function resolveRequestUser(
  auth: AuthService,
  request: FastifyRequest,
): PublicUser | null {
  const user = auth.resolveUser(readSessionToken(request));
  if (user !== null) request.authUser = user;
  return user;
}
