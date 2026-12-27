import { basename, join, resolve } from "node:path";
import type { EmailProviderName } from "./auth/email.ts";
import { isMailboxAddress, type SmtpConfig } from "./auth/smtp.ts";

export type GoogleEnv = {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
};

export type GitHubEnv = {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
};

export type AuthEnv = {
  appOrigin: string;
  sessionTtlMs: number;
  cookieSecure: boolean;
  /** When true, scanner/AI routes require an authenticated session. */
  enforceSessions: boolean;
  emailProvider: EmailProviderName;
  /** Non-null only when `emailProvider` is `smtp`. */
  smtp: SmtpConfig | null;
  google: GoogleEnv | null;
  github: GitHubEnv | null;
  isProduction: boolean;
};

export type ServerEnv = {
  host: string;
  port: number;
  corsOrigins: string[];
  dataDir: string;
  dbPath: string;
  aiConfigPath: string;
  aiConfigLocked: boolean;
  allowLocalAi: boolean;
  maxConcurrentScans: number;
  maxQueuedScans: number;
  /**
   * Paths of DYNIX TRACE's own executables. Path-based findings skip these so
   * the installed application never flags itself as an unsigned binary.
   */
  excludedExecutablePaths: string[];
  auth: AuthEnv;
};

const DEFAULT_CORS_ORIGINS = ["http://localhost:5175", "http://127.0.0.1:5175"];
const DEFAULT_SESSION_TTL_DAYS = 30;
const DEFAULT_SMTP_PORT = 587;
const IMPLICIT_TLS_SMTP_PORT = 465;

function readBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") return true;
  if (normalized === "false" || normalized === "0" || normalized === "no") return false;
  return fallback;
}

function readSessionTtlMs(value: string | undefined): number {
  const raw = value?.trim();
  const days = raw === undefined || raw.length === 0 ? DEFAULT_SESSION_TTL_DAYS : Number(raw);
  if (!Number.isFinite(days) || days <= 0 || days > 365) {
    throw new Error(
      `Invalid AUTH_SESSION_TTL_DAYS "${String(value)}". Expected a number of days between 1 and 365.`,
    );
  }
  return Math.round(days * 24 * 60 * 60 * 1000);
}

/** A provider is configured only when all three required values are present. */
function readProviderCredentials(
  id: string | undefined,
  secret: string | undefined,
  callback: string | undefined,
): { clientId: string; clientSecret: string; callbackUrl: string } | null {
  const clientId = id?.trim() ?? "";
  const clientSecret = secret?.trim() ?? "";
  const callbackUrl = callback?.trim() ?? "";
  if (clientId.length === 0 || clientSecret.length === 0 || callbackUrl.length === 0) {
    return null;
  }
  return { clientId, clientSecret, callbackUrl };
}

export function readEnv(
  source: NodeJS.ProcessEnv = process.env,
  baseDir: string = process.cwd(),
): ServerEnv {
  const host = source.HOST?.trim() || "127.0.0.1";

  const rawPort = source.PORT?.trim() || "3001";
  const port = Number.parseInt(rawPort, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT "${rawPort}". Expected an integer between 1 and 65535.`);
  }

  const configuredOrigins = (source.CORS_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);

  const dataDir = resolve(baseDir, source.DATA_DIR?.trim() || ".data");

  const rawConcurrent = source.DYNIX_MAX_CONCURRENT_SCANS?.trim() || "1";
  const maxConcurrentScans = Number.parseInt(rawConcurrent, 10);
  if (!Number.isInteger(maxConcurrentScans) || maxConcurrentScans < 1 || maxConcurrentScans > 8) {
    throw new Error(
      `Invalid DYNIX_MAX_CONCURRENT_SCANS "${rawConcurrent}". Expected an integer between 1 and 8.`,
    );
  }

  const rawQueued = source.DYNIX_MAX_QUEUED_SCANS?.trim() || "5";
  const maxQueuedScans = Number.parseInt(rawQueued, 10);
  if (!Number.isInteger(maxQueuedScans) || maxQueuedScans < 0 || maxQueuedScans > 100) {
    throw new Error(
      `Invalid DYNIX_MAX_QUEUED_SCANS "${rawQueued}". Expected an integer between 0 and 100.`,
    );
  }

  const excludedExecutablePaths = new Set<string>();
  const configuredSelf = source.DYNIX_TRACE_SELF_EXECUTABLE?.trim();
  if (configuredSelf) {
    excludedExecutablePaths.add(resolve(baseDir, configuredSelf).toLowerCase());
  }
  // The packaged backend runs inside DYNIX TRACE.exe (ELECTRON_RUN_AS_NODE=1);
  // recognizing its own file name keeps self-exclusion working even if the
  // host did not pass the explicit environment variable.
  if (basename(process.execPath).toLowerCase() === "dynix trace.exe") {
    excludedExecutablePaths.add(resolve(process.execPath).toLowerCase());
  }

  return {
    host,
    port,
    corsOrigins: configuredOrigins.length > 0 ? configuredOrigins : [...DEFAULT_CORS_ORIGINS],
    dataDir,
    dbPath: join(dataDir, "dynix-trace.sqlite"),
    // Installed desktop builds point this at the bundled, read-only runtime
    // config and set the lock flag so no route can rewrite or erase it.
    aiConfigPath: source.DYNIX_AI_CONFIG_PATH?.trim()
      ? resolve(baseDir, source.DYNIX_AI_CONFIG_PATH.trim())
      : join(dataDir, "ai-config.json"),
    aiConfigLocked: readBoolean(source.DYNIX_AI_CONFIG_LOCKED, false),
    allowLocalAi: (source.DYNIX_ALLOW_LOCAL_AI ?? "false").trim().toLowerCase() === "true",
    maxConcurrentScans,
    maxQueuedScans,
    excludedExecutablePaths: [...excludedExecutablePaths],
    auth: readAuthEnv(source, configuredOrigins.length > 0 ? configuredOrigins : DEFAULT_CORS_ORIGINS),
  };
}

function readAuthEnv(source: NodeJS.ProcessEnv, corsOrigins: string[]): AuthEnv {
  const isProduction = (source.NODE_ENV ?? "").trim().toLowerCase() === "production";
  const appOrigin = (source.APP_ORIGIN?.trim() || corsOrigins[0] || "http://127.0.0.1:5175").replace(
    /\/+$/,
    "",
  );
  const emailProvider = readEmailProvider(source.EMAIL_PROVIDER);
  const smtp = emailProvider === "smtp" ? readSmtpConfig(source) : null;

  return {
    appOrigin,
    sessionTtlMs: readSessionTtlMs(source.AUTH_SESSION_TTL_DAYS),
    // Local development runs over http, where a Secure cookie would never be
    // sent. Production defaults to Secure and can be overridden explicitly.
    cookieSecure: readBoolean(source.AUTH_COOKIE_SECURE, isProduction),
    enforceSessions: readBoolean(source.AUTH_ENFORCE_SESSIONS, isProduction),
    emailProvider,
    smtp,
    google: readProviderCredentials(
      source.GOOGLE_CLIENT_ID,
      source.GOOGLE_CLIENT_SECRET,
      source.GOOGLE_CALLBACK_URL,
    ),
    github: readProviderCredentials(
      source.GITHUB_CLIENT_ID,
      source.GITHUB_CLIENT_SECRET,
      source.GITHUB_CALLBACK_URL,
    ),
    isProduction,
  };
}

function readEmailProvider(value: string | undefined): EmailProviderName {
  const raw = (value ?? "none").trim().toLowerCase();
  if (raw.length === 0 || raw === "none") return "none";
  if (raw === "file" || raw === "smtp") return raw;
  throw new Error(`Invalid EMAIL_PROVIDER "${raw}". Expected "none", "file" or "smtp".`);
}

/**
 * SMTP is fail-fast: choosing `smtp` without a host or sender is a
 * configuration error, not a silent downgrade to `none`. TLS stays required
 * unless SMTP_ALLOW_INSECURE=true is set for a local relay or test harness.
 */
function readSmtpConfig(source: NodeJS.ProcessEnv): SmtpConfig {
  const host = (source.SMTP_HOST ?? "").trim();
  if (host.length === 0) {
    throw new Error('EMAIL_PROVIDER "smtp" requires SMTP_HOST.');
  }

  const secure = readBoolean(source.SMTP_SECURE, false);
  const defaultPort = secure ? IMPLICIT_TLS_SMTP_PORT : DEFAULT_SMTP_PORT;
  const rawPort = (source.SMTP_PORT ?? "").trim();
  let port = defaultPort;
  if (rawPort.length > 0) {
    if (!/^\d+$/.test(rawPort)) {
      throw new Error(`Invalid SMTP_PORT "${rawPort}". Expected an integer between 1 and 65535.`);
    }
    port = Number.parseInt(rawPort, 10);
    if (port < 1 || port > 65535) {
      throw new Error(`Invalid SMTP_PORT "${rawPort}". Expected an integer between 1 and 65535.`);
    }
  }

  const user = (source.SMTP_USER ?? "").trim();
  const pass = source.SMTP_PASS ?? "";
  if (user.length === 0 && pass.length > 0) {
    throw new Error("SMTP_PASS is set but SMTP_USER is empty.");
  }
  if (user.length > 0 && pass.length === 0) {
    throw new Error("SMTP_USER is set but SMTP_PASS is empty.");
  }

  const from = (source.EMAIL_FROM ?? "").trim();
  if (from.length === 0) {
    throw new Error('EMAIL_PROVIDER "smtp" requires EMAIL_FROM.');
  }
  if (!isMailboxAddress(from)) {
    throw new Error(`Invalid EMAIL_FROM "${from}". Expected a bare email address.`);
  }

  return {
    host,
    port,
    secure,
    requireTls: !readBoolean(source.SMTP_ALLOW_INSECURE, false),
    user,
    pass,
    from,
  };
}
