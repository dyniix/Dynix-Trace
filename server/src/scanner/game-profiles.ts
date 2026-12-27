import {
  SCAN_GAME_CATEGORIES,
  SCAN_GAME_PROFILES,
  type ScanGameCategory,
  type ScanGameProfile,
} from "./contracts.ts";

/**
 * Phase 4A — the centralized, typed game-profile registry (schema v2).
 *
 * This is the single source of truth for what a profile *is*, what it
 * requires, what it may inspect and what it explicitly cannot inspect today.
 * The frontend receives the same definitions from the API, so a profile is
 * never defined twice.
 */

export const GAME_PROFILE_SCHEMA_VERSION = "2.0.0";
export const GAME_PROFILE_REGISTRY_VERSION = "2.0.0";
export const GAME_RULE_SET_VERSION = "1.0.0";

/** The coverage vocabulary for one evidence source. */
export const COVERAGE_STATUSES = [
  "COMPLETE",
  "PARTIAL",
  "NOT_IMPLEMENTED",
  "UNSUPPORTED",
  "UNAVAILABLE",
  "PERMISSION_DENIED",
  "FAILED",
  "SKIPPED",
] as const;
export type CoverageStatus = (typeof COVERAGE_STATUSES)[number];

/** How an emulator installation relates to the supported target. */
export const EMULATOR_COMPATIBILITY_STATUSES = [
  "SUPPORTED_TARGET",
  "VERSION_MISMATCH",
  "UNVERIFIED",
  "NOT_APPLICABLE",
] as const;
export type EmulatorCompatibilityStatus = (typeof EMULATOR_COMPATIBILITY_STATUSES)[number];

export type ProfilePlatform =
  | "windows-android-emulator"
  | "windows-desktop-java"
  | "windows-desktop";

export type EvidenceSourceRequirement = {
  /** Stable source identifier, e.g. `emulator-installation` or `java-process`. */
  id: string;
  label: string;
  /** Required sources that were not collected make the coverage `PARTIAL`. */
  required: boolean;
};

export type GameCapability = {
  id: string;
  label: string;
  status: CoverageStatus;
  detail: string;
  reason: string | null;
};

export type GameProfileDefinition = {
  id: ScanGameProfile;
  displayName: string;
  category: ScanGameCategory;
  platform: ProfilePlatform;
  environment: string;
  /** Version of this profile definition. */
  schemaVersion: string;
  /** Version of the deterministic rule set the profile uses. */
  ruleSetVersion: string;
  registryVersion: string;
  requiredEvidenceSources: EvidenceSourceRequirement[];
  optionalEvidenceSources: EvidenceSourceRequirement[];
  /** Collector identifiers that may run for this profile. */
  applicableCollectors: string[];
  applicableRuleIds: string[];
  notImplementedRuleIds: string[];
  /** How an installation of this game is discovered, when it is discovered. */
  discoveryMethods: string[];
  knownLimitations: string[];
  /** Honest implementation status of the profile as a whole. */
  implementationStatus: "SUPPORTED" | "PARTIAL" | "NOT_IMPLEMENTED";
  expectedScanScope: string;
  compatibilityChecks: { id: string; label: string }[];
  capabilities: GameCapability[];
  knownFalsePositiveRisks: string[];
  unsupportedDetectionCategories: string[];
};

const SHARED_RULE_IDS = [
  "masquerading-system-binary",
  "unsigned-executable-user-location",
  "executable-in-temp-location",
];

const SHARED_COLLECTORS = [
  "process-inventory",
  "executable-metadata",
  "security-posture",
  "startup-persistence",
  "history-comparison",
  "trusted-baseline",
];

const ANDROID_COLLECTORS = [...SHARED_COLLECTORS, "emulator-discovery", "emulator-file-integrity"];

function sharedCapabilities(): GameCapability[] {
  return [
    {
      id: "process-inventory",
      label: "Windows process inventory",
      status: "COMPLETE" as CoverageStatus,
      detail: "Process table, executable path, signer, SHA-256, size and timestamps.",
      reason: null,
    },
    {
      id: "emulator-discovery",
      label: "Emulator installation discovery",
      status: "COMPLETE" as CoverageStatus,
      detail: "Uninstall registry entries and known install locations for the supported families.",
      reason: null,
    },
    {
      id: "trusted-baseline",
      label: "Trusted baseline comparison",
      status: "COMPLETE" as CoverageStatus,
      detail:
        "Version-aware comparison of inspected files against a verified reference catalog.",
      reason: null,
    },
    {
      id: "defender-posture",
      label: "Windows Defender posture",
      status: "COMPLETE" as CoverageStatus,
      detail: "Read-only Defender status, preferences and exclusion configuration.",
      reason: null,
    },
    {
      id: "startup-inventory",
      label: "Startup and persistence inventory",
      status: "COMPLETE" as CoverageStatus,
      detail: "Read-only Run/RunOnce, Startup-folder and bounded scheduled-task metadata.",
      reason: null,
    },
  ];
}

function emulatorFileCapability(): GameCapability {
  return {
    id: "emulator-file-inspection",
    label: "Emulator core file integrity",
    status: "NOT_IMPLEMENTED",
    detail:
      "The shared emulator file collector inspects the configured core files of a confirmed installation root.",
    reason:
      "The inspection needs a confirmed installation path. When discovery finds no confirmed path, no file is inspected and no file conclusion is drawn.",
  };
}

function memoryCapability(): GameCapability {
  return {
    id: "emulator-memory-inspection",
    label: "Emulator process memory inspection",
    status: "NOT_IMPLEMENTED",
    detail: "No memory inspection of the emulator or the game process is implemented.",
    reason:
      "Reading another process's memory is not implemented and is out of the read-only, user-mode scope of this scanner.",
  };
}

const ANDROID_FALSE_POSITIVES = [
  "An installed emulator is normal software and is never a finding by itself.",
  "A running emulator process is never a finding by itself.",
  "A version mismatch is a coverage limitation, not a cheating verdict.",
];

const PROFILES: Record<ScanGameProfile, GameProfileDefinition> = {
  free_fire: {
    id: "free_fire",
    displayName: "Free Fire",
    category: "android-emulator",
    platform: "windows-android-emulator",
    environment:
      "Android emulator game. BlueStacks 5, BlueStacks 4, MSI App Player 5 and MSI App Player 4 are the supported emulator targets; the actual installed version is discovered at runtime and matched to its major-line target.",
    schemaVersion: GAME_PROFILE_SCHEMA_VERSION,
    ruleSetVersion: GAME_RULE_SET_VERSION,
    registryVersion: GAME_PROFILE_REGISTRY_VERSION,
    requiredEvidenceSources: [
      { id: "process-inventory", label: "Windows process inventory", required: true },
      { id: "emulator-installation", label: "Emulator installation discovery", required: true },
    ],
    optionalEvidenceSources: [
      { id: "emulator-file-integrity", label: "Emulator core file integrity", required: false },
      { id: "security-posture", label: "Windows Defender posture", required: false },
      { id: "startup-inventory", label: "Startup inventory", required: false },
    ],
    applicableCollectors: ANDROID_COLLECTORS,
    applicableRuleIds: [...SHARED_RULE_IDS],
    notImplementedRuleIds: ["emulator-memory-inspection", "game-process-integrity"],
    discoveryMethods: [
      "Uninstall registry entries (BlueStacks 5/4, MSI App Player 5/4)",
      "Known install locations of the supported emulator families",
    ],
    knownLimitations: [
      "No game-specific file reference is trusted, so no game-file rule exists.",
      "The emulator file inspection needs a confirmed installation path.",
    ],
    implementationStatus: "PARTIAL",
    expectedScanScope:
      "Windows-wide process/metadata collection plus emulator discovery for the supported families; the game-agnostic rules R1-R3 apply.",
    compatibilityChecks: [
      { id: "emulator-target-version", label: "Discovered emulator matches the supported target version" },
      { id: "emulator-install-path", label: "A confirmed installation path is available" },
    ],
    capabilities: [
      ...sharedCapabilities(),
      emulatorFileCapability(),
      memoryCapability(),
      {
        id: "game-process-integrity",
        label: "Game-specific file rules for Free Fire",
        status: "NOT_IMPLEMENTED",
        detail: "No Free Fire specific file rules exist.",
        reason:
          "No verified Free Fire reference hashes or documented modification criteria are available, so no rule can be stated without inventing a signature.",
      },
    ],
    knownFalsePositiveRisks: [...ANDROID_FALSE_POSITIVES],
    unsupportedDetectionCategories: [
      "In-memory modification",
      "Emulator configuration tampering",
      "Game-specific asset or script modification",
    ],
  },
  bgmi: {
    id: "bgmi",
    displayName: "BGMI",
    category: "android-emulator",
    platform: "windows-android-emulator",
    environment:
      "Android emulator game. BlueStacks 5, BlueStacks 4, MSI App Player 5 and MSI App Player 4 are the supported emulator targets; the actual installed version is discovered at runtime and matched to its major-line target.",
    schemaVersion: GAME_PROFILE_SCHEMA_VERSION,
    ruleSetVersion: GAME_RULE_SET_VERSION,
    registryVersion: GAME_PROFILE_REGISTRY_VERSION,
    requiredEvidenceSources: [
      { id: "process-inventory", label: "Windows process inventory", required: true },
      { id: "emulator-installation", label: "Emulator installation discovery", required: true },
    ],
    optionalEvidenceSources: [
      { id: "emulator-file-integrity", label: "Emulator core file integrity", required: false },
      { id: "security-posture", label: "Windows Defender posture", required: false },
      { id: "startup-inventory", label: "Startup inventory", required: false },
    ],
    applicableCollectors: ANDROID_COLLECTORS,
    applicableRuleIds: [...SHARED_RULE_IDS],
    notImplementedRuleIds: ["emulator-memory-inspection", "game-process-integrity"],
    discoveryMethods: [
      "Uninstall registry entries (BlueStacks 5/4, MSI App Player 5/4)",
      "Known install locations of the supported emulator families",
    ],
    knownLimitations: [
      "No game-specific file reference is trusted, so no game-file rule exists.",
      "The emulator file inspection needs a confirmed installation path.",
    ],
    implementationStatus: "PARTIAL",
    expectedScanScope:
      "Windows-wide process/metadata collection plus emulator discovery for the supported families; the game-agnostic rules R1-R3 apply.",
    compatibilityChecks: [
      { id: "emulator-target-version", label: "Discovered emulator matches the supported target version" },
      { id: "emulator-install-path", label: "A confirmed installation path is available" },
    ],
    capabilities: [
      ...sharedCapabilities(),
      emulatorFileCapability(),
      memoryCapability(),
      {
        id: "game-process-integrity",
        label: "Game-specific file rules for BGMI",
        status: "NOT_IMPLEMENTED",
        detail: "No BGMI specific file rules exist.",
        reason:
          "No verified BGMI reference hashes or documented modification criteria are available, so no rule can be stated without inventing a signature.",
      },
    ],
    knownFalsePositiveRisks: [...ANDROID_FALSE_POSITIVES],
    unsupportedDetectionCategories: [
      "In-memory modification",
      "Emulator configuration tampering",
      "Game-specific asset or script modification",
    ],
  },
  call_of_duty_mobile: {
    id: "call_of_duty_mobile",
    displayName: "Call of Duty Mobile",
    category: "android-emulator",
    platform: "windows-android-emulator",
    environment:
      "Android emulator game. BlueStacks 5, BlueStacks 4, MSI App Player 5 and MSI App Player 4 are the supported emulator targets; the actual installed version is discovered at runtime and matched to its major-line target.",
    schemaVersion: GAME_PROFILE_SCHEMA_VERSION,
    ruleSetVersion: GAME_RULE_SET_VERSION,
    registryVersion: GAME_PROFILE_REGISTRY_VERSION,
    requiredEvidenceSources: [
      { id: "process-inventory", label: "Windows process inventory", required: true },
      { id: "emulator-installation", label: "Emulator installation discovery", required: true },
    ],
    optionalEvidenceSources: [
      { id: "emulator-file-integrity", label: "Emulator core file integrity", required: false },
      { id: "security-posture", label: "Windows Defender posture", required: false },
      { id: "startup-inventory", label: "Startup inventory", required: false },
    ],
    applicableCollectors: ANDROID_COLLECTORS,
    applicableRuleIds: [...SHARED_RULE_IDS],
    notImplementedRuleIds: ["emulator-memory-inspection", "game-process-integrity"],
    discoveryMethods: [
      "Uninstall registry entries (BlueStacks 5/4, MSI App Player 5/4)",
      "Known install locations of the supported emulator families",
    ],
    knownLimitations: [
      "No game-specific file reference is trusted, so no game-file rule exists.",
      "The emulator file inspection needs a confirmed installation path.",
    ],
    implementationStatus: "PARTIAL",
    expectedScanScope:
      "Windows-wide process/metadata collection plus emulator discovery for the supported families; the game-agnostic rules R1-R3 apply.",
    compatibilityChecks: [
      { id: "emulator-target-version", label: "Discovered emulator matches the supported target version" },
      { id: "emulator-install-path", label: "A confirmed installation path is available" },
    ],
    capabilities: [
      ...sharedCapabilities(),
      emulatorFileCapability(),
      memoryCapability(),
      {
        id: "game-process-integrity",
        label: "Game-specific file rules for Call of Duty Mobile",
        status: "NOT_IMPLEMENTED",
        detail: "No Call of Duty Mobile specific file rules exist.",
        reason:
          "No verified reference hashes or documented modification criteria are available, so no rule can be stated without inventing a signature.",
      },
    ],
    knownFalsePositiveRisks: [...ANDROID_FALSE_POSITIVES],
    unsupportedDetectionCategories: [
      "In-memory modification",
      "Emulator configuration tampering",
      "Game-specific asset or script modification",
    ],
  },
  minecraft_java: {
    id: "minecraft_java",
    displayName: "Minecraft Java Edition",
    category: "desktop",
    platform: "windows-desktop-java",
    environment:
      "Desktop Java application. The launcher's directory, the Java process and a user-selected game directory would be the relevant surfaces.",
    schemaVersion: GAME_PROFILE_SCHEMA_VERSION,
    ruleSetVersion: GAME_RULE_SET_VERSION,
    registryVersion: GAME_PROFILE_REGISTRY_VERSION,
    requiredEvidenceSources: [
      { id: "process-inventory", label: "Windows process inventory", required: true },
    ],
    optionalEvidenceSources: [
      { id: "java-process-metadata", label: "Java process metadata", required: false },
      { id: "game-directory", label: "Configured game directory", required: false },
      { id: "mod-metadata", label: "Mod loader and mod metadata", required: false },
      { id: "security-posture", label: "Windows Defender posture", required: false },
    ],
    applicableCollectors: [...SHARED_COLLECTORS],
    applicableRuleIds: [...SHARED_RULE_IDS],
    notImplementedRuleIds: [
      "minecraft-mod-loader-inspection",
      "minecraft-game-directory-inspection",
      "minecraft-jar-integrity",
    ],
    discoveryMethods: [
      "Windows process inventory (a Java process is visible; the game directory is not)",
    ],
    knownLimitations: [
      "No game directory is configured, so no launcher or mod metadata can be read.",
      "The process collector does not capture command lines, so the game directory cannot be derived.",
    ],
    implementationStatus: "PARTIAL",
    expectedScanScope:
      "Windows-wide process/metadata collection with the game-agnostic rules R1-R3; no game directory or mod inspection.",
    compatibilityChecks: [
      { id: "java-process-present", label: "A Java process is running" },
    ],
    capabilities: [
      ...sharedCapabilities(),
      {
        id: "minecraft-mod-loader-inspection",
        label: "Mod loader and mod inspection",
        status: "NOT_IMPLEMENTED",
        detail: "No mod loader or mod metadata is collected.",
        reason:
          "Minecraft Java legitimately supports mods, launchers and development tooling. Without a documented, user-consented directory and a trustworthy reference, a mod can only be a false-positive source, so no rule is defined.",
      },
      {
        id: "minecraft-game-directory-inspection",
        label: "User game directory inspection",
        status: "NOT_IMPLEMENTED",
        detail: "No game directory, mods folder or launcher profile is read.",
        reason:
          "The scanner does not read user directories: a directory choice is operator configuration, and scanning it indiscriminately would inspect personal files.",
      },
      {
        id: "minecraft-jar-integrity",
        label: "JAR file integrity",
        status: "NOT_IMPLEMENTED",
        detail: "No JAR file is hashed or verified.",
        reason:
          "An unsigned or modified JAR is normal for the Java ecosystem and is not evidence of cheating on its own.",
      },
    ],
    knownFalsePositiveRisks: [
      "A mod loader, a launcher or an unsigned JAR is legitimate software and must never be a finding by itself.",
      "Development tools and build output look like unknown executables and are not findings by themselves.",
    ],
    unsupportedDetectionCategories: [
      "Mod or resource-pack tampering",
      "Launcher or account tampering",
      "Java agent injection",
    ],
  },
  valorant: {
    id: "valorant",
    displayName: "Valorant",
    category: "desktop",
    platform: "windows-desktop",
    environment:
      "Desktop game protected by a kernel anti-cheat. Only ordinary user-mode process metadata is available.",
    schemaVersion: GAME_PROFILE_SCHEMA_VERSION,
    ruleSetVersion: GAME_RULE_SET_VERSION,
    registryVersion: GAME_PROFILE_REGISTRY_VERSION,
    requiredEvidenceSources: [
      { id: "process-inventory", label: "Windows process inventory", required: true },
    ],
    optionalEvidenceSources: [
      { id: "client-integrity", label: "Game client integrity", required: false },
      { id: "security-posture", label: "Windows Defender posture", required: false },
    ],
    applicableCollectors: [...SHARED_COLLECTORS],
    applicableRuleIds: [...SHARED_RULE_IDS],
    notImplementedRuleIds: [
      "valorant-client-integrity",
      "valorant-anticheat-tampering",
      "valorant-injection-detection",
    ],
    discoveryMethods: [
      "Windows process inventory (the game client is visible as a process)",
    ],
    knownLimitations: [
      "The anti-cheat internals are not accessible through supported user-mode inspection.",
      "No trusted client reference is available, so no client-integrity check can be stated.",
    ],
    implementationStatus: "PARTIAL",
    expectedScanScope:
      "Windows-wide process/metadata collection with the game-agnostic rules R1-R3; no anti-cheat or client-integrity inspection.",
    compatibilityChecks: [
      { id: "client-process-present", label: "The game client process is running" },
    ],
    capabilities: [
      ...sharedCapabilities(),
      {
        id: "valorant-client-integrity",
        label: "Game client integrity",
        status: "NOT_IMPLEMENTED",
        detail: "No client binary comparison is performed.",
        reason:
          "No verified reference for the client build exists, and the client is protected.",
      },
      {
        id: "valorant-anticheat-tampering",
        label: "Anti-cheat tampering detection",
        status: "UNSUPPORTED",
        detail: "Nothing about the protected anti-cheat internals is inspected.",
        reason:
          "The anti-cheat internals are not accessible through supported user-mode inspection. Bypassing or reading them is explicitly out of scope for this read-only scanner.",
      },
      {
        id: "valorant-injection-detection",
        label: "Injection or overlay detection",
        status: "NOT_IMPLEMENTED",
        detail: "No injection, overlay or handle analysis is performed.",
        reason:
          "Overlays, capture tools and development tooling are legitimate on the same machine, so a process or file name alone is not evidence.",
      },
    ],
    knownFalsePositiveRisks: [
      "Overlays, recording tools and legitimate overlays are common and are never findings by themselves.",
      "An unknown executable name is not evidence.",
    ],
    unsupportedDetectionCategories: [
      "Anti-cheat internal state",
      "Kernel-level visibility",
      "Injected module or handle detection",
    ],
  },
};

export function gameProfileDefinition(profile: ScanGameProfile): GameProfileDefinition {
  return PROFILES[profile];
}

export function listGameProfiles(): GameProfileDefinition[] {
  return SCAN_GAME_PROFILES.map((profile) => PROFILES[profile]);
}

export function applicableRuleIds(profile: ScanGameProfile): readonly string[] {
  return PROFILES[profile].applicableRuleIds;
}

export function applicableCollectors(profile: ScanGameProfile): readonly string[] {
  return PROFILES[profile].applicableCollectors;
}

export function isCollectorApplicable(
  profile: ScanGameProfile | null,
  collector: string,
): boolean {
  if (profile === null) return true;
  return PROFILES[profile].applicableCollectors.includes(collector);
}

export function unavailableGameCapabilities(
  profile: ScanGameProfile,
): GameCapability[] {
  return PROFILES[profile].capabilities.filter(
    (capability) => capability.status !== "COMPLETE",
  );
}

export function isAndroidEmulatorProfile(profile: ScanGameProfile): boolean {
  return PROFILES[profile].category === "android-emulator";
}

export function isDesktopProfile(profile: ScanGameProfile): boolean {
  return PROFILES[profile].category === "desktop";
}

export const GAME_CATEGORIES = SCAN_GAME_CATEGORIES;
