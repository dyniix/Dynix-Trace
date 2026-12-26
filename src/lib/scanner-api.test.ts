import { describe, expect, it, vi } from "vitest";
import { createScannerClient, ScannerApiError } from "@/lib/scanner-api";

function jsonResponse(body: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
  return vi.fn((url: string, init?: RequestInit) => handler(url, init));
}

function scanJob(overrides: Record<string, unknown> = {}) {
  return {
    scanId: "scan-1",
    status: "COMPLETED",
    platform: "win32",
    scannerVersion: "1.0.0",
    collectorProvenance: "windows-native",
    progress: null,
    checksAttempted: 4,
    checksCompleted: 4,
    processCount: 4,
    findingsCount: 0,
    warnings: [],
    limitations: [],
    error: null,
    createdAt: "2026-10-01T10:00:00.000Z",
    startedAt: "2026-10-01T10:00:01.000Z",
    completedAt: "2026-10-01T10:00:10.000Z",
    ...overrides,
  };
}

async function expectApiError(promise: Promise<unknown>): Promise<ScannerApiError> {
  const caught = await promise.then(
    () => null,
    (error: unknown) => error,
  );
  expect(caught).toBeInstanceOf(ScannerApiError);
  return caught as ScannerApiError;
}

describe("scanner-api client", () => {
  it("getScan sends a single GET and returns the parsed scan envelope", async () => {
    const fetchMock = makeFetch(async () => jsonResponse({ scan: scanJob() }));
    const client = createScannerClient("http://api.test", fetchMock);

    const job = await client.getScan("scan 1/x");

    expect(job.scanId).toBe("scan-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("http://api.test/api/scanner/scans/scan%201%2Fx");
    expect(fetchMock.mock.calls[0][1]?.method ?? "GET").toBe("GET");
  });

  it("deduplicates identical concurrent GETs and allows fresh requests afterwards", async () => {
    const fetchMock = makeFetch(async () => jsonResponse({ scan: scanJob() }));
    const client = createScannerClient("http://api.test", fetchMock);

    const [a, b] = await Promise.all([client.getScan("scan-1"), client.getScan("scan-1")]);
    expect(a.scanId).toBe(b.scanId);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await client.getScan("scan-1");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("startScan POSTs the validated game profile and returns the scan summary", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({ scan: { scanId: "scan-9", status: "QUEUED" } }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const result = await client.startScan("free_fire");

    expect(result).toEqual({ scanId: "scan-9", status: "QUEUED", gameProfile: null });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/api/scanner/scans");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify({ gameProfile: "free_fire" }));
    expect((init?.headers as Record<string, string>)["content-type"]).toBe("application/json");
  });

  it("cancelScan POSTs to the cancel route", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({ scan: { scanId: "scan-1", status: "CANCELLED" } }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const result = await client.cancelScan("scan-1");

    expect(result.status).toBe("CANCELLED");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/api/scanner/scans/scan-1/cancel");
    expect(init?.method).toBe("POST");
  });

  it("listScans passes the limit and validates every job", async () => {
    const fetchMock = makeFetch(async () => jsonResponse({ scans: [scanJob(), scanJob({ scanId: "scan-2" })] }));
    const client = createScannerClient("http://api.test", fetchMock);

    const jobs = await client.listScans(25);

    expect(jobs.map((job) => job.scanId)).toEqual(["scan-1", "scan-2"]);
    expect(fetchMock.mock.calls[0][0]).toBe("http://api.test/api/scanner/scans?limit=25");
  });

  it("rejects list entries with an unknown lifecycle status as INVALID_RESPONSE", async () => {
    const fetchMock = makeFetch(async () => jsonResponse({ scans: [scanJob({ status: "BOGUS" })] }));
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.listScans(25));

    expect(error.code).toBe("INVALID_RESPONSE");
    expect(error.status).toBe(0);
  });

  it("getEvidence builds the limit/offset query and parses the page", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({ evidence: [], count: 0, limit: 50, offset: 100 }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const page = await client.getEvidence("scan-1", { limit: 50, offset: 100 });

    expect(page.offset).toBe(100);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://api.test/api/scanner/scans/scan-1/evidence?limit=50&offset=100",
    );
  });

  it("rejects an evidence envelope without an evidence array", async () => {
    const fetchMock = makeFetch(async () => jsonResponse({ count: 0 }));
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(
      client.getEvidence("scan-1", { limit: 50, offset: 0 }),
    );

    expect(error.code).toBe("INVALID_RESPONSE");
  });

  it("getFindings returns the findings array", async () => {
    const fetchMock = makeFetch(async () => jsonResponse({ findings: [] }));
    const client = createScannerClient("http://api.test", fetchMock);

    expect(await client.getFindings("scan-1")).toEqual([]);
  });

  it("getEmulators unwraps discovery and installations", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        discovery: {
          discoveryId: "scan-1:discovery",
          scanId: "scan-1",
          status: "COMPLETED",
          targets: [],
          installationsFound: 1,
          unresolvedVersionCount: 0,
          conflictingObservations: [],
          sourcesChecked: ["registry-hklm-64"],
          sourcesUnavailable: [],
          warnings: [],
          provenance: "mocked",
          startedAt: "2026-10-01T10:00:01.000Z",
          completedAt: "2026-10-01T10:00:02.000Z",
        },
        installations: [
          {
            evidenceId: "scan-1:emulator:bluestacks-5:0",
            scanId: "scan-1",
            family: "bluestacks-5",
            productName: "BlueStacks 5",
            observedVersion: "5.4.70.1001",
            normalizedVersion: { major: 5, minor: 4, build: 70, revision: 1001 },
            versionMatch: "MATCH",
            targetVersion: "5.4",
            installPath: "C:\\Program Files\\BlueStacks_nxt",
            category: "CONFIRMED",
            confidence: "OBSERVED",
            observations: [],
            conflicts: [],
            registryKey: "BlueStacks_nxt",
            discoveredAt: "2026-10-01T10:00:02.000Z",
            source: "mocked",
            limitations: [],
          },
        ],
        count: 1,
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const overview = await client.getEmulators("scan 1/x");

    expect(overview.discovery?.status).toBe("COMPLETED");
    expect(overview.installations[0]?.family).toBe("bluestacks-5");
    expect(overview.count).toBe(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://api.test/api/scanner/scans/scan%201%2Fx/emulators",
    );
  });

  it("getEmulatorFiles builds the filter query and parses the page", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        files: [
          {
            evidenceId: "scan-1:ef:0",
            scanId: "scan-1",
            installationEvidenceId: "scan-1:emulator:bluestacks-5:0",
            family: "bluestacks-5",
            relativePath: "HD-Player.exe",
            fileName: "HD-Player.exe",
            fileExtension: ".exe",
            path: "C:\\Program Files\\BlueStacks_nxt\\HD-Player.exe",
            pathValidation: "WITHIN_ROOT",
            exists: true,
            isRegularFile: true,
            fileSizeBytes: 4096,
            createdAt: "2026-10-01T00:00:00.000Z",
            modifiedAt: "2026-10-02T00:00:00.000Z",
            hash: { algorithm: "sha256", value: "a".repeat(64), state: "COMPUTED" },
            signature: {
              status: "VALID",
              method: "mock",
              subject: "CN=BlueStack Systems, Inc.",
              issuer: "CN=Test CA",
              thumbprint: "ABC123",
              rawStatus: "Valid",
              checkedAt: "2026-10-19T10:00:00.000Z",
            },
            versionInfo: {
              fileVersion: "5.4.70.1001",
              productVersion: "5.4.70.1001",
              productName: "BlueStacks 5",
              companyName: "BlueStack Systems, Inc.",
            },
            collectedAt: "2026-10-19T10:00:00.000Z",
            collectionMethod: "mock",
            source: "mocked",
            limitations: [],
          },
        ],
        count: 1,
        limit: 10,
        offset: 5,
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const page = await client.getEmulatorFiles("scan-1", {
      installationId: "scan-1:emulator:bluestacks-5:0",
      limit: 10,
      offset: 5,
    });

    expect(page.files[0]?.hash.state).toBe("COMPUTED");
    expect(page.count).toBe(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://api.test/api/scanner/scans/scan-1/emulator-files?installationId=scan-1%3Aemulator%3Abluestacks-5%3A0&limit=10&offset=5",
    );
  });

  it("rejects malformed emulator payloads as INVALID_RESPONSE", async () => {
    const fetchMock = makeFetch(async () => jsonResponse({ installations: [] }));
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.getEmulators("scan-1"));

    expect(error.code).toBe("INVALID_RESPONSE");
  });

  it("getIntegrity unwraps baseline, assessments and summary", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        baseline: {
          schemaVersion: 1,
          catalogId: "builtin",
          provenance: "builtin-empty",
          status: "NO_VERIFIED_BASELINE_AVAILABLE",
          totalEntries: 0,
          verifiedEntries: 0,
          unverifiedEntries: 0,
          invalidEntries: 0,
          referenceSources: [],
          limitations: ["No verified baseline."],
          loadedAt: "2026-10-20T00:00:00.000Z",
        },
        assessments: [{ assessmentId: "a1", classification: "UNVERIFIED_FILE" }],
        count: 1,
        limit: 200,
        offset: 0,
        summary: { filesAssessed: 1, matches: 0, mismatches: 0 },
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const overview = await client.getIntegrity("scan-1");

    expect(fetchMock.mock.calls[0][0]).toBe("http://api.test/api/scanner/scans/scan-1/integrity");
    expect(overview.baseline?.status).toBe("NO_VERIFIED_BASELINE_AVAILABLE");
    expect(overview.assessments[0]?.assessmentId).toBe("a1");
    expect(overview.summary.filesAssessed).toBe(1);
    expect(overview.count).toBe(1);
  });

  it("getIntegrity accepts a scan without any recorded comparison", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        baseline: null,
        assessments: [],
        count: 0,
        limit: 200,
        offset: 0,
        summary: { filesAssessed: 0 },
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const overview = await client.getIntegrity("scan-1");

    expect(overview.baseline).toBeNull();
    expect(overview.assessments).toEqual([]);
  });

  it("rejects malformed integrity payloads as INVALID_RESPONSE", async () => {
    const fetchMock = makeFetch(async () => jsonResponse({ baseline: null, assessments: {} }));
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.getIntegrity("scan-1"));

    expect(error.code).toBe("INVALID_RESPONSE");
  });

  it("getSecurity parses posture and observations with paging", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        posture: {
          scanId: "scan-1",
          status: "PARTIAL",
          platform: "win32",
          source: "windows-native",
          scannerVersion: "1.0.0",
          inspectedAt: "2026-10-20T00:00:00.000Z",
          sources: [
            { source: "defender-status", status: "AVAILABLE", detail: null },
            { source: "defender-preferences", status: "ACCESS_DENIED", detail: "denied" },
          ],
          observationsCount: 3,
          exclusionCount: 0,
          warnings: [],
          limitations: ["Read-only provider data."],
        },
        observations: [
          {
            observationId: "scan-1:sec:0",
            scanId: "scan-1",
            category: "DEFENDER_REAL_TIME_PROTECTION",
            label: "Real-time protection enabled",
            value: "true",
            valueStatus: "OBSERVED",
            source: "defender-status",
            completeness: "COMPLETE",
            collectedAt: "2026-10-20T00:00:00.000Z",
            detail: null,
            limitations: [],
          },
        ],
        count: 3,
        limit: 10,
        offset: 5,
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const overview = await client.getSecurity("scan 1/x", { limit: 10, offset: 5 });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://api.test/api/scanner/scans/scan%201%2Fx/security?limit=10&offset=5",
    );
    expect(overview.posture?.status).toBe("PARTIAL");
    expect(overview.observations[0]?.value).toBe("true");
    expect(overview.count).toBe(3);
  });

  it("getSecurity accepts a scan without an inspection", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        posture: null,
        observations: [],
        count: 0,
        limit: 200,
        offset: 0,
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const overview = await client.getSecurity("scan-1");

    expect(overview.posture).toBeNull();
    expect(overview.observations).toEqual([]);
  });

  it("rejects malformed security payloads as INVALID_RESPONSE", async () => {
    const fetchMock = makeFetch(async () => jsonResponse({ posture: null, observations: {} }));
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.getSecurity("scan-1"));

    expect(error.code).toBe("INVALID_RESPONSE");
  });

  it("getStartup parses inspection and entries with paging", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        inspection: {
          scanId: "scan-1",
          status: "PARTIAL",
          platform: "win32",
          source: "windows-native",
          scannerVersion: "1.0.0",
          inspectedAt: "2026-10-20T00:00:00.000Z",
          sources: [{ source: "scheduled-tasks", status: "AVAILABLE", detail: null }],
          entryCount: 1,
          warnings: [],
          limitations: [],
        },
        entries: [
          {
            entryId: "scan-1:startup:abc",
            scanId: "scan-1",
            source: "scheduled-tasks",
            name: "Example task",
            collectionStatus: "COLLECTED",
            parseStatus: "PARSED",
          },
        ],
        count: 1,
        limit: 10,
        offset: 5,
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const overview = await client.getStartup("scan 1/x", { limit: 10, offset: 5 });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://api.test/api/scanner/scans/scan%201%2Fx/startup?limit=10&offset=5",
    );
    expect(overview.inspection?.status).toBe("PARTIAL");
    expect(overview.entries[0]?.name).toBe("Example task");
    expect(overview.count).toBe(1);
  });

  it("getStartup accepts a scan without an inspection", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        inspection: null,
        entries: [],
        count: 0,
        limit: 200,
        offset: 0,
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const overview = await client.getStartup("scan-1");

    expect(overview.inspection).toBeNull();
    expect(overview.entries).toEqual([]);
  });

  it("rejects malformed startup payloads as INVALID_RESPONSE", async () => {
    const fetchMock = makeFetch(async () => jsonResponse({ inspection: null, entries: {} }));
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.getStartup("scan-1"));

    expect(error.code).toBe("INVALID_RESPONSE");
  });

  it("getHistory builds the paging query and parses comparison and changes", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        comparison: {
          comparisonId: "scan-1:history",
          scanId: "scan-1",
          status: "COMPLETE",
          previousScanId: "scan-0",
          changeCount: 1,
        },
        changes: [{ changeId: "scan-1:history:abc", category: "FILE_HASH_CHANGED" }],
        count: 1,
        limit: 10,
        offset: 5,
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const overview = await client.getHistory("scan 1/x", { limit: 10, offset: 5 });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://api.test/api/scanner/scans/scan%201%2Fx/history?limit=10&offset=5",
    );
    expect(overview.comparison?.status).toBe("COMPLETE");
    expect(overview.changes[0]?.changeId).toBe("scan-1:history:abc");
    expect(overview.count).toBe(1);
  });

  it("getHistory accepts a scan without a recorded comparison", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({ comparison: null, changes: [], count: 0, limit: 100, offset: 0 }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const overview = await client.getHistory("scan-1");

    expect(overview.comparison).toBeNull();
    expect(overview.changes).toEqual([]);
  });

  it("rejects a history envelope without a changes array", async () => {
    const fetchMock = makeFetch(async () => jsonResponse({ comparison: null, count: 0 }));
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.getHistory("scan-1"));

    expect(error.code).toBe("INVALID_RESPONSE");
  });

  it("getCapabilities unwraps the capabilities envelope", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        capabilities: { platform: "win32", osSupported: true, features: {}, limitations: [] },
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const capabilities = await client.getCapabilities();

    expect(capabilities.platform).toBe("win32");
  });

  it("rejects capabilities without platform as INVALID_RESPONSE", async () => {
    const fetchMock = makeFetch(async () => jsonResponse({ capabilities: { osSupported: true } }));
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.getCapabilities());

    expect(error.code).toBe("INVALID_RESPONSE");
  });

  it("maps backend error envelopes to ScannerApiError with code and status", async () => {
    const fetchMock = makeFetch(async () =>
      new Response(JSON.stringify({ error: { code: "INVALID_TRANSITION", message: "Scan is not running." } }), {
        status: 409,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.cancelScan("scan-1"));

    expect(error.code).toBe("INVALID_TRANSITION");
    expect(error.status).toBe(409);
    expect(error.message).toBe("Scan is not running.");
  });

  it("keeps HTTP defaults for non-JSON error bodies", async () => {
    const fetchMock = makeFetch(async () => new Response("boom", { status: 500 }));
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.getScan("scan-1"));

    expect(error.code).toBe("HTTP_500");
    expect(error.status).toBe(500);
  });

  it("maps transport failures to BACKEND_UNREACHABLE", async () => {
    const fetchMock = makeFetch(async () => {
      throw new TypeError("fetch failed");
    });
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.getScan("scan-1"));

    expect(error.code).toBe("BACKEND_UNREACHABLE");
    expect(error.status).toBe(0);
  });

  it("rejects a 200 response whose body is not JSON as INVALID_RESPONSE", async () => {
    const fetchMock = makeFetch(async () => new Response("<html>hi</html>", { status: 200 }));
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.getScan("scan-1"));

    expect(error.code).toBe("INVALID_RESPONSE");
  });

  it("getScanEvents builds the after/limit cursor query and parses events", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        events: [
          { seq: 4, kind: "command", text: "dynix-trace scan", createdAt: "2026-10-01T10:00:02.000Z" },
          { seq: 5, kind: "risk", text: "HIGH · svchost.exe", createdAt: "2026-10-01T10:00:03.000Z" },
        ],
        count: 2,
        nextAfter: 5,
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const page = await client.getScanEvents("scan 1/x", { after: 3, limit: 500 });

    expect(page.events.map((event) => event.seq)).toEqual([4, 5]);
    expect(page.events[1]!.kind).toBe("risk");
    expect(page.nextAfter).toBe(5);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://api.test/api/scanner/scans/scan%201%2Fx/events?after=3&limit=500",
    );
  });

  it("falls back to the last event seq when nextAfter is missing", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        events: [{ seq: 9, kind: "info", text: "x", createdAt: "2026-10-01T10:00:02.000Z" }],
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const page = await client.getScanEvents("scan-1", { after: 0 });

    expect(page.nextAfter).toBe(9);
  });

  it("rejects events with unknown kinds as INVALID_RESPONSE", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        events: [{ seq: 1, kind: "scream", text: "x", createdAt: "2026-10-01T10:00:02.000Z" }],
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.getScanEvents("scan-1", { after: 0 }));

    expect(error.code).toBe("INVALID_RESPONSE");
  });

  it("getScanReport unwraps the report envelope", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        report: {
          generatedAt: "2026-10-01T10:00:12.000Z",
          job: scanJob(),
          findings: [],
          risk: { basis: "heuristic", score: 12, band: "LOW", factors: [] },
          stats: {
            evidenceRecords: 0,
            evidenceTruncated: false,
            signatures: { valid: 0, unsigned: 0, invalid: 0, unknown: 0, unavailable: 0, notChecked: 0 },
            hashes: { present: 0, missing: 0 },
            paths: { withPath: 0, withoutPath: 0, system: 0, userWritable: 0, temp: 0, other: 0 },
          },
        },
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const report = await client.getScanReport("scan-1");

    expect(report.risk.score).toBe(12);
    expect(report.risk.band).toBe("LOW");
    expect(fetchMock.mock.calls[0][0]).toBe("http://api.test/api/scanner/scans/scan-1/report");
  });

  it("rejects a report whose risk basis is not heuristic", async () => {
    const fetchMock = makeFetch(async () =>
      jsonResponse({
        report: {
          generatedAt: "2026-10-01T10:00:12.000Z",
          job: scanJob(),
          findings: [],
          risk: { basis: "vibes", score: 12, band: "LOW", factors: [] },
          stats: {},
        },
      }),
    );
    const client = createScannerClient("http://api.test", fetchMock);

    const error = await expectApiError(client.getScanReport("scan-1"));

    expect(error.code).toBe("INVALID_RESPONSE");
  });
});
