import assert from "node:assert/strict";
import { test } from "node:test";
import { STARTUP_SOURCE_NAMES } from "../src/scanner/contracts.ts";
import { normalizeStartupInspection } from "../src/scanner/startup-normalize.ts";
import { createWindowsStartupPersistenceCollector } from "../src/scanner/windows/startup.ts";

const STATUSES = ["AVAILABLE", "UNAVAILABLE", "ACCESS_DENIED", "NOT_SUPPORTED", "NOT_CHECKED", "FAILED"];
const INSPECTION_STATUSES = ["COMPLETED", "PARTIAL", "UNAVAILABLE", "FAILED"];

test(
  "the real Windows startup collector reports bounded, read-only and redacted evidence",
  {
    skip: process.platform !== "win32" ? "Windows-only integration test" : false,
    timeout: 60000,
  },
  async () => {
    const collector = createWindowsStartupPersistenceCollector();
    assert.equal(collector.provenance, "windows-native");
    const raw = await collector.inspectStartup({ signal: new AbortController().signal });
    assert.equal(raw.sourceStatuses.length, 9);
    assert.deepEqual(
      [...new Set(raw.sourceStatuses.map((source) => source.source))].sort(),
      [...STARTUP_SOURCE_NAMES].sort(),
    );
    for (const source of raw.sourceStatuses) {
      assert.equal(STATUSES.includes(source.status), true, source.status);
    }

    const homePath = process.env.USERPROFILE;
    assert.equal(typeof homePath, "string");
    const normalized = normalizeStartupInspection(raw, {
      scanId: "scan-real-startup",
      source: collector.provenance,
      platform: process.platform,
      scannerVersion: collector.scannerVersion,
      inspectedAt: new Date().toISOString(),
      homePath,
    });
    assert.equal(
      INSPECTION_STATUSES.includes(normalized.inspection.status),
      true,
      currentInspection(raw),
    );
    assert.equal(normalized.entries.length, normalized.inspection.entryCount);
    assert.equal(normalized.entries.length <= 500, true);
    for (const entry of normalized.entries) {
      assert.equal(STARTUP_SOURCE_NAMES.includes(entry.source), true);
      assert.equal(entry.name.length > 0, true);
      assert.equal(entry.location.length > 0, true);
      assert.equal(entry.entryId.startsWith("scan-real-startup:startup:"), true);
      assert.equal(
        [entry.command, entry.executablePath, entry.arguments, entry.workingDirectory].some(
          (value) =>
            value !== null &&
            homePath !== undefined &&
            value.toLowerCase().includes(homePath.toLowerCase()),
        ),
        false,
      );
      assert.equal(entry.targetScope === "LOCAL_ABSOLUTE" || entry.executablePath === null, true);
    }
  },
);

function currentInspection(
  raw: Awaited<ReturnType<ReturnType<typeof createWindowsStartupPersistenceCollector>["inspectStartup"]>>,
): string {
  return `sources: ${raw.sourceStatuses
    .map((source) => `${source.source}=${source.status}${source.detail ? ` (${source.detail})` : ""}`)
    .join(", ")}`;
}
