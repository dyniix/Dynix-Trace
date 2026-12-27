import { existsSync } from "node:fs";
import { join } from "node:path";
import type { EmulatorFamily } from "../contracts.ts";
import type {
  CollectionContext,
  EmulatorDiscoveryCollector,
  RawEmulatorDiscovery,
  RawEmulatorObservation,
  RawEmulatorSourceStatus,
} from "../ports.ts";
import { WINDOWS_SCANNER_VERSION } from "./collector.ts";
import { createRegistryReader, type RegistryReader } from "./registry.ts";

export const EMULATOR_DISCOVERY_VERSION = WINDOWS_SCANNER_VERSION;

/** Marker executable shipped by both supported BlueStacks-family products. */
const PRODUCT_MARKER_FILE = "HD-Player.exe";

const MSI_APP_PLAYER_PATTERN = /msi\s+app\s+player/i;
const MSI_5_NAME_PATTERN = /msi\s+app\s+player\s+5(?:\s|$|[.,(_-])/i;
const MSI_4_NAME_PATTERN = /msi\s+app\s+player\s+4(?:\s|$|[.,(_-])/i;
const MSI_5_KEY_PATTERN = /(?:^|[\s_-])msi(?:[\s_-]*(?:app[\s_-]*)?player)?[\s_-]?5$/i;
const MSI_4_KEY_PATTERN = /(?:^|[\s_-])msi(?:[\s_-]*(?:app[\s_-]*)?player)?[\s_-]?4$/i;
/**
 * Real MSI App Player 4 installers use `BlueStacks_msi2` as the uninstall key
 * and `C:\Program Files\BlueStacks_msi2` as the default directory even though
 * the product version is 4.x. The digit is an installer lineage ID, not the
 * product major.
 */
const MSI_4_KEY_ALIAS_PATTERN = /^bluestacks[\s_-]?msi2$/i;
const MSI_KEY_PATTERN = /(?:^|[\s_-])msi(?:[\s_-]*(?:app[\s_-]*)?player)?(?:$|[\s_-])/i;
const BLUESTACKS_5_NAME_PATTERNS = [
  /^bluestacks\s+5(?:\s|$|[.,(_-])/i,
  /bluestacks\s+app\s+player\s+5/i,
];
const BLUESTACKS_4_NAME_PATTERNS = [
  /^bluestacks\s+4(?:\s|$|[.,(_-])/i,
  /bluestacks\s+app\s+player\s+4/i,
  // BlueStacks 4's 64-bit installer ships as "BlueStacks (64-bit)".
  /^bluestacks\s*(?:\(\s*)?64[\s-]?bit\s*\)?/i,
];
const BLUESTACKS_5_KEY_PATTERN = /^bluestacks[\s_-]?nxt$/i;
const BLUESTACKS_4_KEY_PATTERN = /^bluestacks(?:[\s_-]?(?:4|bgp64))?$/i;

function majorFamilyFromVersion(displayVersion: string | null | undefined): 4 | 5 | null {
  if (typeof displayVersion !== "string") {
    return null;
  }
  const trimmed = displayVersion.trim();
  const match = /^v?(\d{1,5})(?:\.|$)/i.exec(trimmed);
  if (match === null) {
    return null;
  }
  const major = Number(match[1]);
  return major === 5 ? 5 : major === 4 ? 4 : null;
}

/**
 * Maps an uninstall entry to one of the four supported emulator families.
 * Product identity is decided by the vendor's product name and uninstall
 * key name, never by inferred shared components: publisher metadata is not a
 * discriminator because BlueStacks-family products can share a publisher,
 * and display names are frequently tampered with (this machine's real entry
 * is named just "BlueStacks"). MSI App Player is matched before BlueStacks
 * so a BlueStacks-based entry can never be mislabeled as MSI; an entry whose
 * display name and key disagree about the family or major line is left
 * unclassified instead of guessed.
 *
 * Explicit evidence wins over the reported product version: a decoy
 * `BlueStacks_msi5` key with version `6.99.99.999` classifies as `msi-5`
 * and later reports a version mismatch. A generic "MSI App Player" name is
 * resolved to the 5 or 4 line by an explicit key or product-name major,
 * otherwise by the reported display version; without any major evidence it
 * is left unclassified rather than assigned a product-level target.
 *
 * Vendor installer lineage aliases are honoured: BlueStacks 4's 64-bit build
 * uses `BlueStacks_bgp64` / "BlueStacks (64-bit)", and MSI App Player 4 uses
 * `BlueStacks_msi2`. The trailing digits in those names are installer lineage
 * IDs and do not describe the product major line.
 */
export function classifyUninstallProduct(
  displayName: string,
  keyName: string,
  displayVersion: string | null = null,
): EmulatorFamily | null {
  const name = displayName.trim();
  const key = keyName.trim();
  const msiName = MSI_APP_PLAYER_PATTERN.test(name);
  const msiNameMajor = msiName
    ? MSI_5_NAME_PATTERN.test(name)
      ? 5
      : MSI_4_NAME_PATTERN.test(name)
        ? 4
        : null
    : null;
  const msiKeyMajor = MSI_5_KEY_PATTERN.test(key)
    ? 5
    : MSI_4_KEY_PATTERN.test(key) || MSI_4_KEY_ALIAS_PATTERN.test(key)
      ? 4
      : null;
  const msiKey = msiKeyMajor !== null || MSI_KEY_PATTERN.test(key);
  const bs5Name = BLUESTACKS_5_NAME_PATTERNS.some((pattern) => pattern.test(name));
  const bs4Name = BLUESTACKS_4_NAME_PATTERNS.some((pattern) => pattern.test(name));
  const bs5Key = BLUESTACKS_5_KEY_PATTERN.test(key);
  const bs4Key = BLUESTACKS_4_KEY_PATTERN.test(key);
  const blueStacksName = /bluestacks/i.test(name);

  if (/msi/i.test(name) && !msiName) {
    return null;
  }
  if (msiName || msiKey) {
    // An MSI identity under a pure BlueStacks key or a BlueStacks display
    // name is conflicting evidence, not a guessable product.
    if (bs5Key || bs4Key || blueStacksName) {
      return null;
    }
    if (msiNameMajor !== null && msiKeyMajor !== null && msiNameMajor !== msiKeyMajor) {
      return null;
    }
    const resolvedMajor =
      msiNameMajor ?? msiKeyMajor ?? majorFamilyFromVersion(displayVersion);
    if (resolvedMajor === null) {
      return null;
    }
    return resolvedMajor === 5 ? "msi-5" : "msi-4";
  }
  if (bs5Name) {
    return msiKey || bs4Key ? null : "bluestacks-5";
  }
  if (bs4Name) {
    return msiKey || bs5Key ? null : "bluestacks-4";
  }
  if (bs5Key) {
    return msiKey ? null : "bluestacks-5";
  }
  if (bs4Key) {
    return msiKey ? null : "bluestacks-4";
  }
  return null;
}

export type KnownLocationCandidate = {
  family: EmulatorFamily;
  directory: string;
};

/**
 * Vendor-documented default installation directories for the supported
 * products. These are hints only: a candidate counts as an observation only
 * when the product marker executable is present inside it, and directory
 * evidence is always reported as inferred, never as version proof.
 */
export function knownLocationDirectories(
  env: Record<string, string | undefined>,
): KnownLocationCandidate[] {
  const roots = [env.ProgramFiles, env["ProgramFiles(x86)"]];
  const candidates: KnownLocationCandidate[] = [];
  const seen = new Set<string>();
  for (const root of roots) {
    if (typeof root !== "string" || root.trim().length === 0) {
      continue;
    }
    for (const candidate of [
      { family: "bluestacks-5" as const, directory: join(root, "BlueStacks_nxt") },
      { family: "bluestacks-4" as const, directory: join(root, "BlueStacks") },
      { family: "bluestacks-4" as const, directory: join(root, "BlueStacks_bgp64") },
      { family: "msi-5" as const, directory: join(root, "BlueStacks_msi5") },
      { family: "msi-4" as const, directory: join(root, "BlueStacks_msi2") },
      { family: "msi-4" as const, directory: join(root, "BlueStacks_msi4") },
    ]) {
      const key = candidate.directory.toLowerCase();
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      candidates.push(candidate);
    }
  }
  return candidates;
}

export type KnownLocationProbeOptions = {
  env?: Record<string, string | undefined>;
  fileExists?: (path: string) => boolean;
};

/**
 * Bounded, non-recursive probe of the vendor default directories. Never
 * scans disks or lists directory contents: it performs at most one marker
 * existence check per known location.
 */
export function probeKnownInstallLocations(
  options: KnownLocationProbeOptions = {},
): RawEmulatorObservation[] {
  const env = options.env ?? process.env;
  const fileExists = options.fileExists ?? ((path: string) => existsSync(path));
  const observations: RawEmulatorObservation[] = [];
  for (const candidate of knownLocationDirectories(env)) {
    if (!fileExists(join(candidate.directory, PRODUCT_MARKER_FILE))) {
      continue;
    }
    observations.push({
      family: candidate.family,
      source: "known-install-location",
      displayName: null,
      observedVersion: null,
      installPath: candidate.directory,
      registryKey: null,
    });
  }
  return observations;
}

function locationHintForFamily(
  hints: readonly RawEmulatorObservation[],
  family: EmulatorFamily,
  registryKey: string,
): RawEmulatorObservation | undefined {
  const candidates = hints.filter((hint) => hint.family === family);
  const normalizedKey = registryKey.trim().toLowerCase();
  if (normalizedKey.length > 0) {
    const matchingDirectory = candidates.find((hint) => {
      const installPath = hint.installPath;
      if (typeof installPath !== "string" || installPath.length === 0) {
        return false;
      }
      const segments = installPath.split(/[\\/]/);
      return segments[segments.length - 1]?.toLowerCase() === normalizedKey;
    });
    if (matchingDirectory !== undefined) {
      return matchingDirectory;
    }
  }
  return candidates[0];
}

function abortError(): Error {
  const abort = new Error("The scan was cancelled.");
  abort.name = "AbortError";
  return abort;
}

export type WindowsEmulatorDiscoveryOptions = {
  registry?: RegistryReader;
  environment?: KnownLocationProbeOptions;
};

/**
 * Read-only emulator discovery: structured uninstall registry metadata plus
 * the bounded known-location probe. Never starts, stops or modifies an
 * emulator, never executes registry-derived values, and never inspects
 * files beyond the marker existence checks.
 */
export function createWindowsEmulatorDiscoveryCollector(
  options: WindowsEmulatorDiscoveryOptions = {},
): EmulatorDiscoveryCollector {
  const registry = options.registry ?? createRegistryReader();
  return {
    provenance: "windows-native",
    scannerVersion: EMULATOR_DISCOVERY_VERSION,
    async discoverEmulators(context: CollectionContext): Promise<RawEmulatorDiscovery> {
      if (context.signal?.aborted) {
        throw abortError();
      }
      const registryOutcome = await registry.readUninstallEntries(context);
      if (context.signal?.aborted) {
        throw abortError();
      }

      const observations: RawEmulatorObservation[] = [];
      // The vendor default directory is probed first: it is the only source
      // that can locate an installation whose uninstall entry states no
      // install path, which is the normal state for BlueStacks.
      const locationHints = probeKnownInstallLocations(options.environment);

      // A default directory can only be attributed to a family that has
      // exactly one uninstall entry without an install path. With several
      // such entries the directory cannot be attributed to one of them.
      const unlocatedPerFamily = new Map<EmulatorFamily, number>();
      for (const entry of registryOutcome.entries) {
        const family = classifyUninstallProduct(
          entry.displayName,
          entry.keyName,
          entry.displayVersion,
        );
        if (family === null || entry.installLocation !== null) {
          continue;
        }
        unlocatedPerFamily.set(family, (unlocatedPerFamily.get(family) ?? 0) + 1);
      }

      const attributedHints = new Set<EmulatorFamily>();
      for (const entry of registryOutcome.entries) {
        const family = classifyUninstallProduct(
          entry.displayName,
          entry.keyName,
          entry.displayVersion,
        );
        if (family === null) {
          continue;
        }
        let installPath = entry.installLocation;
        let installPathInferred = false;
        if (installPath === null && unlocatedPerFamily.get(family) === 1) {
          const hint = locationHintForFamily(locationHints, family, entry.keyName);
          if (hint !== undefined) {
            installPath = hint.installPath ?? null;
            installPathInferred = installPath !== null;
            if (installPathInferred) {
              attributedHints.add(family);
            }
          }
        }
        observations.push({
          family,
          source: entry.source,
          displayName: entry.displayName,
          observedVersion: entry.displayVersion,
          installPath,
          registryKey: entry.keyName,
          installPathInferred,
        });
      }
      // A default-directory marker that could not be attributed to a specific
      // uninstall entry is still reported as a hint for a family that has no
      // registry entry at all.
      observations.push(
        ...locationHints.filter(
          (hint) => !attributedHints.has(hint.family) && !unlocatedPerFamily.has(hint.family),
        ),
      );

      const sourceStatuses: RawEmulatorSourceStatus[] = [
        ...registryOutcome.sourceStatuses,
        { source: "known-install-location", available: true, detail: null },
      ];

      return {
        observations,
        sourceStatuses,
        warnings: [...registryOutcome.warnings],
      };
    },
  };
}
