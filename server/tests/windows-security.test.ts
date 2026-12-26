import assert from "node:assert/strict";
import { test } from "node:test";
import { SECURITY_SOURCE_NAMES } from "../src/scanner/contracts.ts";
import { normalizeSecurityInspection } from "../src/scanner/security-normalize.ts";
import { createWindowsSecurityPostureCollector } from "../src/scanner/windows/security-posture.ts";

const SOURCE_STATUSES = [
  "AVAILABLE",
  "UNAVAILABLE",
  "ACCESS_DENIED",
  "NOT_SUPPORTED",
  "FAILED",
];

const POSTURE_STATUSES = ["COMPLETED", "PARTIAL", "UNAVAILABLE", "FAILED"];

test(
  "the real Windows security collector stays read-only and reports bounded, honest results",
  { skip: process.platform !== "win32" ? "Windows-only integration test" : false },
  async () => {
    const collector = createWindowsSecurityPostureCollector();
    assert.equal(collector.provenance, "windows-native");
    const controller = new AbortController();
    const raw = await collector.inspectSecurity({ signal: controller.signal });

    assert.equal(raw.observations.length <= 500, true);
    assert.equal(raw.sourceStatuses.length, 3);
    assert.deepEqual(
      raw.sourceStatuses.map((source) => source.source).sort(),
      [...SECURITY_SOURCE_NAMES].sort(),
    );
    for (const source of raw.sourceStatuses) {
      assert.equal(SOURCE_STATUSES.includes(source.status), true, source.status);
    }

    const normalized = normalizeSecurityInspection(raw, {
      scanId: "scan-real-security",
      source: collector.provenance,
      platform: process.platform,
      scannerVersion: collector.scannerVersion,
      inspectedAt: new Date().toISOString(),
      homePath: process.env.USERPROFILE,
    });
    assert.equal(
      POSTURE_STATUSES.includes(normalized.posture.status),
      true,
      currentPosture(raw),
    );
    assert.equal(
      normalized.posture.sources.every((source) =>
        SOURCE_STATUSES.includes(source.status),
      ),
      true,
    );
    for (const observation of normalized.observations) {
      assert.equal(observation.source.length > 0, true);
      assert.equal(observation.label.length > 0, true);
      assert.equal(
        observation.value === null ||
          !observation.value.toLowerCase().includes("sampleuser"),
        true,
      );
    }
  },
);

function currentPosture(raw: Awaited<ReturnType<ReturnType<typeof createWindowsSecurityPostureCollector>["inspectSecurity"]>>): string {
  return `sources: ${raw.sourceStatuses
    .map((source) => `${source.source}=${source.status}${source.detail ? ` (${source.detail})` : ""}`)
    .join(", ")}`;
}
