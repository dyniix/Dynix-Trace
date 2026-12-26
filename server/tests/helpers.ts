import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import type { AiRetryDeps } from "../src/ai/adapters.ts";
import { buildApp, type AuthOverrides, type ScannerOverrides } from "../src/app.ts";import { readEnv, type ServerEnv } from "../src/env.ts";
import { isTerminalScanStatus } from "../src/scanner/lifecycle.ts";
import type { ScanJob } from "../src/scanner/contracts.ts";
import type { ScanPersistencePort } from "../src/scanner/ports.ts";
import type { ScannerOrchestrator } from "../src/scanner/orchestrator.ts";
import type { AuthService } from "../src/auth/service.ts";

export type TestContext = {
  app: FastifyInstance;
  env: ServerEnv;
  scanner: {
    persistence: ScanPersistencePort;
    orchestrator: ScannerOrchestrator;
  };
  auth: AuthService;
  cleanup: () => Promise<void>;
};

export type TestAppOptions = {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  retryDeps?: AiRetryDeps;
  scanner?: ScannerOverrides;
  auth?: AuthOverrides;
  dbPath?: string;
};

export async function createTestApp(options: TestAppOptions = {}): Promise<TestContext> {
  const dir = mkdtempSync(join(tmpdir(), "dynix-trace-test-"));
  const env = readEnv(options.env ?? {}, dir);
  // Phase 3C: an explicit scanner override means "hermetic unless you say
  // otherwise". Without this, a partial override silently ran the *real*
  // Windows collectors (emulator discovery, Defender, startup), which made
  // unit tests depend on machine speed and occasionally exceeded the scan
  // timeout. Production wiring is unaffected: `buildApp` without an override
  // still registers the real collectors.
  const scanner: ScannerOverrides | undefined =
    options.scanner === undefined
      ? undefined
      : {
          processCollector: null,
          executableCollector: null,
          emulatorDiscoveryCollector: null,
          emulatorFileCollector: null,
          baselineProvider: null,
          securityCollector: null,
          startupCollector: null,
          ...options.scanner,
        };
  const built = await buildApp({
    env,
    dbPath: options.dbPath ?? ":memory:",
    fetchImpl: options.fetchImpl,
    retryDeps: options.retryDeps,
    scanner,
    auth: options.auth,
  });
  await built.app.ready();
  return {
    app: built.app,
    env,
    scanner: built.scanner,
    auth: built.auth,
    cleanup: async () => {
      await built.app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export async function waitForTerminalScan(
  persistence: ScanPersistencePort,
  scanId: string,
  timeoutMs: number = 8000,
): Promise<ScanJob> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const job = await persistence.getJob(scanId);
    if (job !== null && isTerminalScanStatus(job.status)) {
      return job;
    }
    if (Date.now() > deadline) {
      throw new Error(
        `Scan "${scanId}" did not reach a terminal state within ${timeoutMs} ms (last: ${job?.status ?? "missing"}).`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
