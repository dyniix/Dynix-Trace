import type {
  BaselineProvider,
  EmulatorDiscoveryCollector,
  EmulatorFileCollector,
  ExecutableMetadataCollector,
  ProcessInventoryCollector,
  ScannerCapabilities,
  ScannerCapabilityProvider,
  ScannerFeatureAvailability,
  SecurityPostureCollector,
  StartupPersistenceCollector,
} from "./ports.ts";

export type CapabilityDetectionOptions = {
  platform?: string;
  processCollector?: ProcessInventoryCollector | null;
  executableCollector?: ExecutableMetadataCollector | null;
  emulatorDiscoveryCollector?: EmulatorDiscoveryCollector | null;
  emulatorFileCollector?: EmulatorFileCollector | null;
  baselineProvider?: BaselineProvider | null;
  securityCollector?: SecurityPostureCollector | null;
  startupCollector?: StartupPersistenceCollector | null;
};

const ENGINE_MISSING_REASON = "Process collection engine is not implemented yet.";
const EXECUTABLE_REASON = "Executable metadata collection is not implemented yet.";
const HASH_REASON = "SHA-256 hashing is not implemented yet.";
const SIGNATURE_REASON = "Signature verification is not implemented yet.";
const EMULATOR_REASON = "Emulator discovery is not available on this platform.";
const EMULATOR_FILE_REASON = "Emulator file integrity collection is not available on this platform.";
const BASELINE_REASON =
  "Trusted baseline comparison is not available because no baseline provider is registered.";
const SECURITY_REASON =
  "Read-only Windows security posture inspection is not available on this platform.";
const STARTUP_REASON =
  "Read-only Windows startup and persistence inspection is not available on this platform.";

function availability(impl: unknown, reason: string): ScannerFeatureAvailability {
  return impl ? { available: true, reason: null } : { available: false, reason };
}

/**
 * Reports what the scanner can actually do right now, based on the platform
 * and the collectors that are genuinely registered. Nothing here collects
 * OS data; when no real collector is registered the capabilities are
 * reported as unavailable instead of simulated.
 */
export async function detectScannerCapabilities(
  options: CapabilityDetectionOptions = {},
): Promise<ScannerCapabilities> {
  const platform = options.platform ?? process.platform;
  const osSupported = platform === "win32";
  const processCollector = options.processCollector ?? null;
  const executableCollector = options.executableCollector ?? null;
  const emulatorDiscoveryCollector = options.emulatorDiscoveryCollector ?? null;
  const emulatorFileCollector = options.emulatorFileCollector ?? null;
  const baselineProvider = options.baselineProvider ?? null;
  const securityCollector = options.securityCollector ?? null;
  const startupCollector = options.startupCollector ?? null;

  const limitations: string[] = [];
  if (!osSupported) {
    limitations.push(
      `Platform "${platform}" is not supported; the process inventory scanner targets Windows only.`,
    );
  }
  if (!processCollector) {
    limitations.push(`${ENGINE_MISSING_REASON} No real OS inventory can be collected.`);
  } else if (processCollector.provenance === "mocked") {
    limitations.push(
      "Mocked collector registered: any evidence produced is simulated test data, not real Windows inventory.",
    );
  } else {
    limitations.push(
      emulatorDiscoveryCollector
        ? emulatorFileCollector
          ? "Process inventory plus read-only emulator discovery and a configured emulator file set. Memory, network and arbitrary files are not inspected; startup inspection is limited to documented autorun sources."
          : "Process inventory plus read-only emulator discovery from uninstall registry entries and known install locations. Files, memory, network and arbitrary registry values are not inspected; startup inspection is limited to documented autorun sources."
        : "Process inventory only: files, memory, network and arbitrary registry values are not inspected; startup inspection is limited to documented autorun sources.",
    );
  }
  if (!executableCollector) {
    limitations.push(`${EXECUTABLE_REASON} Hashes and signatures are not collected.`);
  }
  if (!emulatorDiscoveryCollector) {
    limitations.push(`${EMULATOR_REASON} Emulator installations are not checked.`);
  } else if (emulatorDiscoveryCollector.provenance === "mocked") {
    limitations.push(
      "Mocked emulator collector registered: emulator discovery results are simulated test data.",
    );
  }
  if (!emulatorFileCollector) {
    limitations.push(`${EMULATOR_FILE_REASON} Emulator files are not inspected.`);
  } else if (emulatorFileCollector.provenance === "mocked") {
    limitations.push(
      "Mocked emulator file collector registered: file integrity results are simulated test data.",
    );
  }
  if (!baselineProvider) {
    limitations.push(`${BASELINE_REASON} File hashes remain informational only.`);
  } else if (!emulatorFileCollector) {
    limitations.push(
      "A baseline provider is registered, but without emulator file evidence no comparison can be performed.",
    );
  } else {
    limitations.push(
      "Baseline comparison is deterministic and read-only. No independently verified vendor baseline is bundled; real scans report NO_VERIFIED_BASELINE_AVAILABLE until a verified reference is provisioned.",
    );
  }
  if (!securityCollector) {
    limitations.push(`${SECURITY_REASON} Defender status and exclusions are not checked.`);
  } else if (securityCollector.provenance === "mocked") {
    limitations.push(
      "Mocked security posture collector registered: Defender and exclusion results are simulated test data.",
    );
  } else {
    limitations.push(
      "Security posture is read-only and best-effort: Defender fields and exclusions depend on provider permissions, and no protection setting is modified.",
    );
  }
  if (!startupCollector) {
    limitations.push(`${STARTUP_REASON} Run/RunOnce keys, Startup folders and scheduled tasks are not checked.`);
  } else if (startupCollector.provenance === "mocked") {
    limitations.push(
      "Mocked startup collector registered: startup entry and task results are simulated test data.",
    );
  } else {
    limitations.push(
      "Startup inspection is read-only and bounded: Run/RunOnce keys, direct Startup-folder items and metadata for non-Windows scheduled-task actions are observed; commands are never executed and shortcut targets are never followed.",
    );
  }

  return {
    platform,
    osSupported,
    collectorProvenance: processCollector?.provenance ?? null,
    scannerVersion: processCollector?.scannerVersion ?? null,
    features: {
      processInventory: availability(processCollector, ENGINE_MISSING_REASON),
      executableMetadata: availability(executableCollector, EXECUTABLE_REASON),
      sha256Hashing: availability(executableCollector, HASH_REASON),
      signatureVerification: availability(executableCollector, SIGNATURE_REASON),
      emulatorDiscovery: availability(emulatorDiscoveryCollector, EMULATOR_REASON),
      emulatorFileIntegrity: availability(emulatorFileCollector, EMULATOR_FILE_REASON),
      baselineComparison: availability(
        baselineProvider !== null && emulatorFileCollector !== null ? { provider: baselineProvider } : null,
        BASELINE_REASON,
      ),
      securityPosture: availability(securityCollector, SECURITY_REASON),
      startupPersistence: availability(startupCollector, STARTUP_REASON),
    },
    limitations,
  };
}

export function createCapabilityProvider(
  options: CapabilityDetectionOptions = {},
): ScannerCapabilityProvider {
  return {
    detectCapabilities: () => detectScannerCapabilities(options),
  };
}
