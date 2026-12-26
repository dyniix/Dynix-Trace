import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BUILTIN_BASELINE_LIMITATION,
  createBuiltinBaselineCatalog,
  createLocalBaselineProvider,
  summarizeBaselineCatalog,
} from "../src/scanner/baseline.ts";
import { makeBaselineEntry, makeCatalog, HASH_A } from "./support/baseline-fixtures.ts";

const NOW = () => new Date("2026-10-20T00:00:00.000Z");

test("built-in baseline ships no invented references and reports that limitation", () => {
  const catalog = createBuiltinBaselineCatalog("2026-10-20T00:00:00.000Z");
  assert.equal(catalog.entries.length, 0);
  assert.equal(catalog.provenance, "builtin-empty");
  const state = summarizeBaselineCatalog(catalog, "2026-10-20T00:00:00.000Z");
  assert.equal(state.status, "NO_VERIFIED_BASELINE_AVAILABLE");
  assert.equal(state.totalEntries, 0);
  assert.equal(state.verifiedEntries, 0);
  assert.equal(state.limitations.includes(BUILTIN_BASELINE_LIMITATION), true);
});

test("no configured baseline file loads the built-in empty catalog without warnings", async () => {
  const provider = createLocalBaselineProvider({ filePath: null, now: NOW });
  const result = await provider.loadBaselines({});
  assert.equal(result.catalog.entries.length, 0);
  assert.equal(result.state.status, "NO_VERIFIED_BASELINE_AVAILABLE");
  assert.deepEqual(result.warnings, []);
});

test("a missing configured baseline file is treated as no verified baseline", async () => {
  const provider = createLocalBaselineProvider({
    filePath: "C:\\missing\\baseline.json",
    now: NOW,
    readFileImpl: async () => {
      const error = new Error("not found") as NodeJS.ErrnoException;
      error.code = "ENOENT";
      throw error;
    },
  });
  const result = await provider.loadBaselines({});
  assert.equal(result.state.status, "NO_VERIFIED_BASELINE_AVAILABLE");
  assert.equal(result.state.provenance, "builtin-empty");
  assert.deepEqual(result.warnings, []);
});

test("an imported catalog cannot escalate its entries to trusted references", async () => {
  const claimedVerified = makeBaselineEntry({ baselineEntryId: "claimed-verified" });
  const provider = createLocalBaselineProvider({
    filePath: "C:\\baseline.json",
    now: NOW,
    readFileImpl: async () =>
      JSON.stringify({
        schemaVersion: 1,
        catalogId: "imported",
        generatedAt: "2026-10-19T00:00:00.000Z",
        entries: [claimedVerified],
      }),
  });
  const result = await provider.loadBaselines({});
  assert.equal(result.state.status, "NO_VERIFIED_BASELINE_AVAILABLE");
  assert.equal(result.state.provenance, "local-import");
  assert.equal(result.state.verifiedEntries, 0);
  assert.equal(result.state.unverifiedEntries, 1);
  const imported = result.catalog.entries[0];
  assert.ok(imported);
  assert.equal(imported.trustState, "USER_IMPORTED_UNVERIFIED");
  assert.equal(imported.verificationMethod, "administrator-import");
  assert.equal(imported.verifiedAt, null);
  assert.equal(imported.confidence, "LOW");
  assert.equal(result.warnings.some((warning) => warning.code === "BASELINE_SCHEMA_INVALID"), true);
});

test("malformed JSON and malformed hashes are rejected without inventing a baseline", async () => {
  const invalidJson = createLocalBaselineProvider({
    filePath: "C:\\baseline.json",
    now: NOW,
    readFileImpl: async () => "{not json",
  });
  const invalidJsonResult = await invalidJson.loadBaselines({});
  assert.equal(invalidJsonResult.state.status, "UNAVAILABLE");
  assert.equal(
    invalidJsonResult.warnings.some((warning) => warning.code === "BASELINE_SCHEMA_INVALID"),
    true,
  );

  const malformedHash = makeBaselineEntry({ baselineEntryId: "bad-hash" });
  const invalidHash = createLocalBaselineProvider({
    filePath: "C:\\baseline.json",
    now: NOW,
    readFileImpl: async () =>
      JSON.stringify({
        schemaVersion: 1,
        entries: [{ ...malformedHash, expectedSha256: "NOT-A-SHA256", trustState: "USER_IMPORTED_UNVERIFIED", verificationMethod: "administrator-import" }],
      }),
  });
  const invalidHashResult = await invalidHash.loadBaselines({});
  assert.equal(invalidHashResult.catalog.entries.length, 0);
  assert.equal(invalidHashResult.state.invalidEntries, 1);
  assert.equal(invalidHashResult.state.status, "NO_VERIFIED_BASELINE_AVAILABLE");
  assert.equal(
    invalidHashResult.warnings.some((warning) => warning.code === "BASELINE_ENTRY_INVALID"),
    true,
  );
});

test("duplicate imported entries keep the first occurrence and ignore the duplicate", async () => {
  const first = makeBaselineEntry({
    baselineEntryId: "duplicate",
    trustState: "USER_IMPORTED_UNVERIFIED",
    verificationMethod: "administrator-import",
    verifiedAt: null,
    expectedSha256: HASH_A,
  });
  const second = { ...first, expectedSha256: "c".repeat(64) };
  const provider = createLocalBaselineProvider({
    filePath: "C:\\baseline.json",
    now: NOW,
    readFileImpl: async () => JSON.stringify({ schemaVersion: 1, entries: [first, second] }),
  });
  const result = await provider.loadBaselines({});
  assert.equal(result.catalog.entries.length, 1);
  assert.equal(result.catalog.entries[0]?.expectedSha256, HASH_A);
  assert.equal(
    result.warnings.some((warning) => warning.message.includes("duplicate baseline")),
    true,
  );
});

test("unreadable baseline files downgrade availability instead of failing the scan", async () => {
  const provider = createLocalBaselineProvider({
    filePath: "C:\\baseline.json",
    now: NOW,
    readFileImpl: async () => {
      const error = new Error("denied") as NodeJS.ErrnoException;
      error.code = "EACCES";
      throw error;
    },
  });
  const result = await provider.loadBaselines({});
  assert.equal(result.state.status, "UNAVAILABLE");
  assert.equal(
    result.warnings.some((warning) => warning.code === "BASELINE_LOAD_FAILED"),
    true,
  );
});

test("an oversized baseline file is refused before parsing or trusting it", async () => {
  const provider = createLocalBaselineProvider({
    filePath: "C:\\baseline.json",
    now: NOW,
    readFileImpl: async () => "x".repeat(2_000_001),
  });
  const result = await provider.loadBaselines({});
  assert.equal(result.state.status, "UNAVAILABLE");
  assert.equal(result.catalog.entries.length, 0);
  assert.equal(
    result.warnings.some(
      (warning) => warning.code === "BASELINE_LOAD_FAILED" && warning.message.includes("2 MB"),
    ),
    true,
  );
});

test("catalog summary counts verified, unverified and invalid entries explicitly", () => {
  const verified = makeBaselineEntry({ baselineEntryId: "verified" });
  const unverified = makeBaselineEntry({
    baselineEntryId: "unverified",
    trustState: "USER_IMPORTED_UNVERIFIED",
    verificationMethod: "administrator-import",
    verifiedAt: null,
    confidence: "LOW",
  });
  const state = summarizeBaselineCatalog(makeCatalog([verified, unverified]), "2026-10-20T00:00:00.000Z", {
    invalidEntries: 2,
  });
  assert.equal(state.status, "VERIFIED_AVAILABLE");
  assert.equal(state.totalEntries, 4);
  assert.equal(state.verifiedEntries, 1);
  assert.equal(state.unverifiedEntries, 1);
  assert.equal(state.invalidEntries, 2);
});
