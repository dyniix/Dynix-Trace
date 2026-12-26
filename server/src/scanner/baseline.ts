import { readFile } from "node:fs/promises";
import { z } from "zod";
import {
  BASELINE_SCHEMA_VERSION,
  emulatorBaselineCatalogSchema,
  emulatorBaselineEntrySchema,
  type BaselineState,
  type EmulatorBaselineCatalog,
  type EmulatorBaselineEntry,
  type ScanWarning,
} from "./contracts.ts";
import type { BaselineLoadResult, BaselineProvider, CollectionContext } from "./ports.ts";

/**
 * DYNIX TRACE ships no independently verified vendor file hashes. This
 * catalogue is intentionally empty: inventing a "trusted" reference would be
 * worse than admitting that no comparison is possible.
 */
export const BUILTIN_BASELINE_LIMITATION =
  "No independently verified vendor baseline is bundled with DYNIX TRACE. File hashes are collected and can be compared with an imported reference, but no trusted match or mismatch can be established from this build alone.";

export const IMPORTED_BASELINE_LIMITATION =
  "Imported baseline entries are never treated as verified merely because the import labels them verified. They are informational only until an independent trust decision is configured.";

const MAX_IMPORTED_BASELINE_BYTES = 2_000_000;

const importedCatalogSchema = z.object({
  schemaVersion: z.literal(BASELINE_SCHEMA_VERSION),
  catalogId: z.string().min(1).max(120).nullish(),
  generatedAt: z.string().nullish(),
  provenance: z.string().nullish(),
  limitations: z.array(z.unknown()).nullish(),
  entries: z.array(z.unknown()).max(5000),
});

function warning(code: ScanWarning["code"], message: string): ScanWarning {
  return { code, message: message.slice(0, 300), occurrences: 1 };
}

export function createBuiltinBaselineCatalog(loadedAt: string): EmulatorBaselineCatalog {
  return {
    schemaVersion: BASELINE_SCHEMA_VERSION,
    catalogId: "dynix-builtin-empty",
    generatedAt: loadedAt,
    provenance: "builtin-empty",
    entries: [],
    limitations: [BUILTIN_BASELINE_LIMITATION],
  };
}

export function summarizeBaselineCatalog(
  catalog: EmulatorBaselineCatalog,
  loadedAt: string,
  extra: { invalidEntries?: number; limitations?: readonly string[] } = {},
): BaselineState {
  const verifiedEntries = catalog.entries.filter(
    (entry) => entry.trustState === "VERIFIED_REFERENCE",
  ).length;
  const invalidEntries = extra.invalidEntries ?? 0;
  const unverifiedEntries = catalog.entries.length - verifiedEntries;
  const limitations = [
    ...catalog.limitations,
    ...(extra.limitations ?? []),
  ];
  if (verifiedEntries === 0) {
    limitations.push(BUILTIN_BASELINE_LIMITATION);
  }
  if (catalog.provenance === "local-import") {
    limitations.push(IMPORTED_BASELINE_LIMITATION);
  }
  if (invalidEntries > 0) {
    limitations.push(`${invalidEntries} imported baseline entr${invalidEntries === 1 ? "y was" : "ies were"} rejected during validation.`);
  }
  return {
    schemaVersion: BASELINE_SCHEMA_VERSION,
    catalogId: catalog.catalogId,
    provenance: catalog.provenance,
    status: verifiedEntries > 0 ? "VERIFIED_AVAILABLE" : "NO_VERIFIED_BASELINE_AVAILABLE",
    totalEntries: catalog.entries.length + invalidEntries,
    verifiedEntries,
    unverifiedEntries,
    invalidEntries,
    referenceSources: [...new Set(catalog.entries.map((entry) => entry.referenceSource))]
      .sort()
      .slice(0, 20),
    limitations: [...new Set(limitations)].slice(0, 12),
    loadedAt,
  };
}

function unavailableState(
  catalog: EmulatorBaselineCatalog,
  loadedAt: string,
  message: string,
): BaselineState {
  const state = summarizeBaselineCatalog(catalog, loadedAt);
  return {
    ...state,
    status: "UNAVAILABLE",
    limitations: [...new Set([message, ...state.limitations])].slice(0, 12),
  };
}

function downgradeImportedEntry(
  entry: EmulatorBaselineEntry,
  index: number,
): { entry: EmulatorBaselineEntry; downgraded: boolean } {
  if (entry.trustState === "INVALID_INCOMPLETE") {
    return { entry, downgraded: false };
  }
  const alreadyImported =
    entry.trustState === "USER_IMPORTED_UNVERIFIED" &&
    entry.verificationMethod === "administrator-import";
  return {
    entry: {
      ...entry,
      trustState: "USER_IMPORTED_UNVERIFIED",
      verificationMethod: "administrator-import",
      verifiedAt: null,
      confidence: entry.confidence === "UNKNOWN" ? "UNKNOWN" : "LOW",
      notes: [
        entry.notes,
        `Imported entry ${index + 1} cannot establish independent trust; trust was capped at USER_IMPORTED_UNVERIFIED.`,
      ]
        .filter((part): part is string => typeof part === "string" && part.length > 0)
        .join(" ")
        .slice(0, 500),
    },
    downgraded: !alreadyImported,
  };
}

export type LocalBaselineReadFile = (path: string, encoding: "utf8") => Promise<string>;

export type LocalBaselineProviderOptions = {
  filePath?: string | null;
  readFileImpl?: LocalBaselineReadFile;
  now?: () => Date;
};

/**
 * Reads an optional local baseline catalogue. The provider is read-only and
 * never writes, merges into, or silently replaces a verified reference.
 */
export function createLocalBaselineProvider(
  options: LocalBaselineProviderOptions = {},
): BaselineProvider {
  const read = options.readFileImpl ?? readFile;
  const now = options.now ?? (() => new Date());
  const configuredPath =
    options.filePath === undefined ? process.env.DYNIX_TRACE_BASELINE_PATH ?? null : options.filePath;

  return {
    async loadBaselines(_context: CollectionContext = {}): Promise<BaselineLoadResult> {
      const loadedAt = now().toISOString();
      const builtin = createBuiltinBaselineCatalog(loadedAt);
      if (configuredPath === null || configuredPath.trim().length === 0) {
        return {
          catalog: builtin,
          state: summarizeBaselineCatalog(builtin, loadedAt),
          warnings: [],
        };
      }

      let text: string;
      try {
        text = await read(configuredPath, "utf8");
      } catch (error) {
        const code = (error as NodeJS.ErrnoException | undefined)?.code;
        if (code === "ENOENT") {
          return {
            catalog: builtin,
            state: summarizeBaselineCatalog(builtin, loadedAt),
            warnings: [],
          };
        }
        const message = "The configured baseline catalogue could not be read; integrity comparison is unavailable.";
        return {
          catalog: builtin,
          state: unavailableState(builtin, loadedAt, message),
          warnings: [
            warning("BASELINE_LOAD_FAILED", "The local baseline catalogue could not be read."),
          ],
        };
      }

      if (Buffer.byteLength(text, "utf8") > MAX_IMPORTED_BASELINE_BYTES) {
        const message = "The configured baseline catalogue is larger than the 2 MB safety limit; integrity comparison is unavailable.";
        return {
          catalog: builtin,
          state: unavailableState(builtin, loadedAt, message),
          warnings: [
            warning("BASELINE_LOAD_FAILED", "The local baseline catalogue exceeds the 2 MB safety limit."),
          ],
        };
      }

      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        const message = "The configured baseline catalogue is not valid JSON; integrity comparison is unavailable.";
        return {
          catalog: builtin,
          state: unavailableState(builtin, loadedAt, message),
          warnings: [
            warning("BASELINE_SCHEMA_INVALID", "The local baseline catalogue is not valid JSON."),
          ],
        };
      }

      const root = importedCatalogSchema.safeParse(json);
      if (!root.success) {
        const message = "The configured baseline catalogue does not match schema version 1; integrity comparison is unavailable.";
        return {
          catalog: builtin,
          state: unavailableState(builtin, loadedAt, message),
          warnings: [
            warning(
              "BASELINE_SCHEMA_INVALID",
              "The local baseline catalogue has an unsupported or malformed structure.",
            ),
          ],
        };
      }

      const warnings: ScanWarning[] = [];
      const seen = new Set<string>();
      const entries: EmulatorBaselineEntry[] = [];
      let invalidEntries = 0;
      let duplicates = 0;
      let downgraded = 0;
      for (const [index, candidate] of root.data.entries.entries()) {
        const parsed = emulatorBaselineEntrySchema.safeParse(candidate);
        if (!parsed.success) {
          invalidEntries += 1;
          continue;
        }
        if (seen.has(parsed.data.baselineEntryId)) {
          duplicates += 1;
          continue;
        }
        seen.add(parsed.data.baselineEntryId);
        const result = downgradeImportedEntry(parsed.data, index);
        if (result.downgraded) {
          downgraded += 1;
        }
        entries.push(result.entry);
      }
      if (invalidEntries > 0) {
        warnings.push(
          warning(
            "BASELINE_ENTRY_INVALID",
            `${invalidEntries} imported baseline entr${invalidEntries === 1 ? "y was" : "ies were"} rejected by schema validation.`,
          ),
        );
      }
      if (duplicates > 0) {
        warnings.push(
          warning(
            "BASELINE_SCHEMA_INVALID",
            `${duplicates} duplicate baseline entr${duplicates === 1 ? "y was" : "ies were"} ignored; the first occurrence was kept.`,
          ),
        );
      }
      if (downgraded > 0) {
        warnings.push(
          warning(
            "BASELINE_SCHEMA_INVALID",
            `${downgraded} imported baseline entr${downgraded === 1 ? "y was" : "ies were"} capped at USER_IMPORTED_UNVERIFIED because local imports cannot establish trust.`,
          ),
        );
      }

      const catalog: EmulatorBaselineCatalog = {
        schemaVersion: BASELINE_SCHEMA_VERSION,
        catalogId: root.data.catalogId ?? "local-import",
        generatedAt:
          typeof root.data.generatedAt === "string" && !Number.isNaN(Date.parse(root.data.generatedAt))
            ? new Date(root.data.generatedAt).toISOString()
            : loadedAt,
        provenance: "local-import",
        entries,
        limitations: [],
      };
      const validated = emulatorBaselineCatalogSchema.safeParse(catalog);
      if (!validated.success) {
        const message = "The imported baseline catalogue failed final validation; integrity comparison is unavailable.";
        return {
          catalog: builtin,
          state: unavailableState(builtin, loadedAt, message),
          warnings: [
            ...warnings,
            warning("BASELINE_SCHEMA_INVALID", "The local baseline catalogue failed validation."),
          ],
        };
      }
      return {
        catalog: validated.data,
        state: summarizeBaselineCatalog(validated.data, loadedAt, {
          invalidEntries,
          limitations:
            entries.length === 0
              ? ["The local baseline file contained no usable entries."]
              : [],
        }),
        warnings,
      };
    },
  };
}
