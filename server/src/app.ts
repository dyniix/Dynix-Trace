import { dirname, join } from "node:path";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError } from "zod";
import type { ServerEnv } from "./env.ts";
import { openDatabase } from "./db.ts";
import { AppError, errorBody } from "./errors.ts";
import type { AiRetryDeps } from "./ai/adapters.ts";
import { createAiConfigService, type AiConfigService } from "./ai/service.ts";
import { registerHealthRoutes } from "./routes/health.ts";
import { registerAiConfigRoutes } from "./routes/ai-config.ts";
import { registerScanRoutes } from "./routes/scans.ts";
import { registerScannerRoutes } from "./routes/scanner.ts";
import { registerAuthRoutes } from "./routes/auth.ts";
import { createAuthService, type AuthService } from "./auth/service.ts";
import type { EmailProvider } from "./auth/email.ts";
import type { GoogleIdTokenVerifier } from "./auth/google.ts";
import { AuthRateLimiter } from "./auth/attempt-limiter.ts";
import { isPublicPath, resolveRequestUser } from "./auth/guard.ts";
import { createScanAnalysisPipeline } from "./ai/analysis-pipeline.ts";
import { createBaselineService } from "./scanner/analysis/baseline-service.ts";
import { createCapabilityProvider } from "./scanner/capabilities.ts";
import { createDefaultFindingRules } from "./scanner/analysis/rules.ts";
import { createLocalBaselineProvider } from "./scanner/baseline.ts";
import type {
  BaselineProvider,
  EmulatorDiscoveryCollector,
  EmulatorFileCollector,
  ExecutableMetadataCollector,
  ProcessInventoryCollector,
  ScanPersistencePort,
  SecurityPostureCollector,
  StartupPersistenceCollector,
} from "./scanner/ports.ts";
import { createScannerPersistence, ensureScannerSchema } from "./scanner/persistence.ts";
import { createScanOrchestrator, type ScannerOrchestrator } from "./scanner/orchestrator.ts";
import { createWindowsProcessCollector } from "./scanner/windows/collector.ts";
import { createWindowsEmulatorDiscoveryCollector } from "./scanner/windows/emulator-discovery.ts";
import { createWindowsEmulatorFileCollector } from "./scanner/windows/emulator-files.ts";
import { createExecutableMetadataCollector } from "./scanner/windows/executable.ts";
import { createWindowsSecurityPostureCollector } from "./scanner/windows/security-posture.ts";
import { createWindowsStartupPersistenceCollector } from "./scanner/windows/startup.ts";

export const SERVER_VERSION = "0.1.0";

export type ScannerOverrides = {
  processCollector?: ProcessInventoryCollector | null;
  executableCollector?: ExecutableMetadataCollector | null;
  emulatorDiscoveryCollector?: EmulatorDiscoveryCollector | null;
  emulatorFileCollector?: EmulatorFileCollector | null;
  baselineProvider?: BaselineProvider | null;
  securityCollector?: SecurityPostureCollector | null;
  startupCollector?: StartupPersistenceCollector | null;
};

export type AuthOverrides = {
  emailProvider?: EmailProvider;
  verifyGoogleIdToken?: GoogleIdTokenVerifier;
  now?: () => number;
  limiter?: AuthRateLimiter;
};

export type BuildAppOptions = {
  env: ServerEnv;
  dbPath?: string;
  fetchImpl?: typeof fetch;
  retryDeps?: AiRetryDeps;
  logger?: boolean;
  scanner?: ScannerOverrides;
  auth?: AuthOverrides;
};

export type BuiltApp = {
  app: FastifyInstance;
  aiConfig: AiConfigService;
  auth: AuthService;
  scanner: {
    persistence: ScanPersistencePort;
    orchestrator: ScannerOrchestrator;
  };
};

/**
 * Phase 4E — request bounds and the loopback host guard.
 */
export const MAX_REQUEST_BODY_BYTES = 1_048_576;

const LOOPBACK_HOST_PATTERN = /^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/i;

export function isLoopbackHostHeader(host: string): boolean {
  return LOOPBACK_HOST_PATTERN.test(host.trim());
}

export async function buildApp(options: BuildAppOptions): Promise<BuiltApp> {
  const { env } = options;
  // Phase 4E — a bounded request body and a strict Host header check.
  // The body limit rejects oversized requests before they are parsed; the Host
  // check is the DNS-rebinding protection for a browser-accessible local API.
  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: MAX_REQUEST_BODY_BYTES,
  });
  app.addHook("onRequest", async (request, reply) => {
    const host = request.headers.host;
    if (host !== undefined && !isLoopbackHostHeader(host)) {
      await reply
        .status(403)
        .send(
          errorBody(
            "INVALID_HOST_HEADER",
            "This local API only answers requests addressed to the loopback interface.",
          ),
        );
    }
  });
  const db = openDatabase(options.dbPath ?? env.dbPath);
  const aiConfig = createAiConfigService(env, options.fetchImpl, options.retryDeps);
  const auth = createAuthService({
    db,
    env,
    fetchImpl: options.fetchImpl,
    now: options.auth?.now,
    emailProvider: options.auth?.emailProvider,
    verifyGoogleIdToken: options.auth?.verifyGoogleIdToken,
  });
  const authLimiter = options.auth?.limiter ?? new AuthRateLimiter(options.auth?.now);

  ensureScannerSchema(db);
  const scannerPersistence = createScannerPersistence(db);
  const onWindows = process.platform === "win32";
  const processCollector =
    options.scanner !== undefined && "processCollector" in options.scanner
      ? (options.scanner.processCollector ?? null)
      : onWindows
        ? createWindowsProcessCollector()
        : null;
  const executableCollector =
    options.scanner !== undefined && "executableCollector" in options.scanner
      ? (options.scanner.executableCollector ?? null)
      : onWindows
        ? createExecutableMetadataCollector()
        : null;
  const emulatorDiscoveryCollector =
    options.scanner !== undefined && "emulatorDiscoveryCollector" in options.scanner
      ? (options.scanner.emulatorDiscoveryCollector ?? null)
      : onWindows
        ? createWindowsEmulatorDiscoveryCollector()
        : null;
  const emulatorFileCollector =
    options.scanner !== undefined && "emulatorFileCollector" in options.scanner
      ? (options.scanner.emulatorFileCollector ?? null)
      : onWindows
        ? createWindowsEmulatorFileCollector()
        : null;
  // Tests that inject scanner components stay hermetic: a baseline provider is
  // only defaulted for the production wiring (no scanner override object).
  const baselineProvider =
    options.scanner !== undefined && "baselineProvider" in options.scanner
      ? (options.scanner.baselineProvider ?? null)
      : options.scanner === undefined && onWindows
        ? createLocalBaselineProvider({
            filePath:
              process.env.DYNIX_TRACE_BASELINE_PATH ??
              join(dirname(options.dbPath ?? env.dbPath), "emulator-baselines.json"),
          })
        : null;
  const securityCollector =
    options.scanner !== undefined && "securityCollector" in options.scanner
      ? (options.scanner.securityCollector ?? null)
      : options.scanner === undefined && onWindows
        ? createWindowsSecurityPostureCollector()
        : null;
  const startupCollector =
    options.scanner !== undefined && "startupCollector" in options.scanner
      ? (options.scanner.startupCollector ?? null)
      : options.scanner === undefined && onWindows
        ? createWindowsStartupPersistenceCollector()
        : null;
  const orchestrator = createScanOrchestrator({
    persistence: scannerPersistence,
    processCollector,
    executableCollector,
    emulatorDiscoveryCollector,
    emulatorFileCollector,
    baselineProvider,
    securityCollector,
    startupCollector,
    rules: createDefaultFindingRules({
      excludedExecutablePaths: env.excludedExecutablePaths,
    }),
    platform: process.platform,
    maxConcurrentScans: env.maxConcurrentScans,
    maxQueuedScans: env.maxQueuedScans,
  });
  await orchestrator.recoverInterruptedScans();
  const scannerCapabilities = createCapabilityProvider({
    processCollector,
    executableCollector,
    emulatorDiscoveryCollector,
    emulatorFileCollector,
    baselineProvider,
    securityCollector,
    startupCollector,
  });

  await app.register(cookie);
  await app.register(cors, {
    origin: env.corsOrigins,
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS"],
  });

  /**
   * Phase 6E - optional session enforcement for the existing API. The routes
   * stay loopback-only regardless; this adds authentication when the
   * deployment asks for it (the default in production).
   */
  if (env.auth.enforceSessions) {
    app.addHook("onRequest", async (request, reply) => {
      if (request.method === "OPTIONS" || isPublicPath(request.url)) return;
      const user = resolveRequestUser(auth, request);
      if (user === null) {
        await reply
          .status(401)
          .send(errorBody("UNAUTHENTICATED", "Sign in to continue."));
      }
    });
  }

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      reply
        .status(error.status)
        .send(errorBody(error.code, error.message, error.details));
      return;
    }
    if (error instanceof ZodError) {
      reply.status(400).send(
        errorBody(
          "VALIDATION_ERROR",
          "Invalid request.",
          error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        ),
      );
      return;
    }
    // Fastify's own 4xx errors (unsupported media type, payload too large,
    // malformed JSON, ...) keep their status instead of being masked as 500.
    const candidate = error as { statusCode?: unknown; code?: unknown; message?: unknown };
    if (
      typeof candidate.statusCode === "number" &&
      candidate.statusCode >= 400 &&
      candidate.statusCode < 500
    ) {
      const code =
        typeof candidate.code === "string" && candidate.code.length > 0
          ? candidate.code
          : "REQUEST_ERROR";
      const message =
        typeof candidate.message === "string" &&
        candidate.message.length > 0 &&
        candidate.message.length <= 200
          ? candidate.message
          : "Invalid request.";
      reply.status(candidate.statusCode).send(errorBody(code, message));
      return;
    }
    request.log.error(error);
    reply.status(500).send(errorBody("INTERNAL_ERROR", "Unexpected server error."));
  });

  app.setNotFoundHandler((request, reply) => {
    reply
      .status(404)
      .send(errorBody("NOT_FOUND", `Route ${request.method} ${request.url} does not exist.`));
  });

  registerHealthRoutes(app, { db, aiConfig, version: SERVER_VERSION });
  registerAuthRoutes(app, { auth, env, limiter: authLimiter });
  registerAiConfigRoutes(app, aiConfig);
  registerScanRoutes(app, db);
  const analysis = createScanAnalysisPipeline({
    persistence: scannerPersistence,
    aiConfig,
    fetchImpl: options.fetchImpl,
    retryDeps: options.retryDeps,
  });
  registerScannerRoutes(app, {
    persistence: scannerPersistence,
    orchestrator,
    capabilities: scannerCapabilities,
    analysis,
    baselines: createBaselineService(scannerPersistence),
  });

  app.addHook("onClose", async () => {
    db.close();
  });

  return {
    app,
    aiConfig,
    auth,
    scanner: { persistence: scannerPersistence, orchestrator },
  };
}
