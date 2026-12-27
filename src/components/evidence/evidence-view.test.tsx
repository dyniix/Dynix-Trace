import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import EvidenceView from "@/components/evidence/evidence-view";
import {
  ScannerApiError,
  type EmulatorFilePage,
  type EmulatorOverview,
  type Finding,
  type IntegrityOverview,
  type ProcessEvidence,
  type ScanJob,
  type ScanReport,
  type ScannerClient,
  type SecurityOverview,
  type StartupOverview,
} from "@/lib/scanner-api";

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

function job(overrides: Partial<ScanJob> = {}): ScanJob {
  return {
    scanId: "scan-1",
    status: "COMPLETED",
    platform: "win32",
    scannerVersion: "1.0.0",
    collectorProvenance: "windows-native",
    gameProfile: null,
    progress: null,
    checksAttempted: 4,
    checksCompleted: 4,
    processCount: 4,
    findingsCount: 2,
    warnings: [],
    limitations: [],
    error: null,
    createdAt: "2026-10-01T10:00:00.000Z",
    startedAt: "2026-10-01T10:00:01.000Z",
    completedAt: "2026-10-01T10:00:10.000Z",
    ...overrides,
  };
}

function findingFixture(): Finding {
  return {
    findingId: "finding-1",
    scanId: "scan-1",
    ruleId: "masquerading-system-binary",
    category: "process_metadata",
    title: "svchost.exe runs outside System32",
    description: "A system binary name was observed outside the system directory.",
    severity: "high",
    verificationStatus: "INFERRED",
    evidenceReferences: [{ kind: "process", refId: "ev-1", label: "svchost.exe (PID 42)" }],
    limitations: [],
    alternativeExplanations: [],
    createdAt: "2026-10-01T10:00:06.000Z",
  };
}

function integrityFixture(): IntegrityOverview {
  return {
    baseline: {
      schemaVersion: 1,
      catalogId: "fixture-catalog",
      provenance: "builtin-empty",
      status: "VERIFIED_AVAILABLE",
      totalEntries: 1,
      verifiedEntries: 1,
      unverifiedEntries: 0,
      invalidEntries: 0,
      referenceSources: ["test fixture"],
      limitations: [],
      loadedAt: "2026-10-20T00:00:00.000Z",
    },
    assessments: [
      {
        assessmentId: "scan-1:ia:0",
        scanId: "scan-1",
        fileEvidenceId: "ev-file-1",
        installationEvidenceId: "scan-1:emulator:bluestacks-5:0",
        family: "bluestacks-5",
        relativePath: "HD-Player.exe",
        classification: "INTEGRITY_MISMATCH",
        comparisonStatus: "MISMATCHED_VERIFIED",
        confidence: "HIGH",
        baselineReferenceIds: ["fixture-bluestacks-5.4-hd-player"],
        observedFacts: ["SHA-256: bbbb"],
        referenceFacts: ["Reference baseline-a: SHA-256 aaaa"],
        limitations: ["A hash difference alone does not establish intent."],
        alternativeExplanations: ["A legitimate software update may have replaced this component."],
        recommendedNextStep: "Verify the installed build against the vendor reference.",
        updatePossible: false,
        signatureAnomaly: false,
        createdAt: "2026-10-20T00:00:00.000Z",
      },
    ],
    count: 1,
    limit: 200,
    offset: 0,
    summary: {
      filesAssessed: 1,
      matches: 0,
      mismatches: 1,
      updateMismatches: 0,
      unverified: 0,
      signatureAnomalies: 0,
      missingExpected: 0,
      conflicts: 0,
      insufficientEvidence: 0,
      collectionWarnings: 0,
    },
  };
}

function emulatorOverviewFixture(): EmulatorOverview {
  return {
    discovery: {
      discoveryId: "scan-1:discovery",
      scanId: "scan-1",
      status: "COMPLETED",
      targets: [
        {
          family: "bluestacks-5",
          displayName: "BlueStacks 5",
          targetVersion: "5",
          outcome: "CONFIRMED",
          installationCount: 1,
        },
        {
          family: "bluestacks-4",
          displayName: "BlueStacks 4",
          targetVersion: "4",
          outcome: "NOT_DETECTED",
          installationCount: 0,
        },
        {
          family: "msi-5",
          displayName: "MSI App Player 5",
          targetVersion: "5",
          outcome: "CONFIRMED",
          installationCount: 1,
        },
        {
          family: "msi-4",
          displayName: "MSI App Player 4",
          targetVersion: "4",
          outcome: "NOT_DETECTED",
          installationCount: 0,
        },
      ],
      installationsFound: 2,
      unresolvedVersionCount: 0,
      conflictingObservations: [],
      sourcesChecked: ["registry-hklm-64", "known-install-location"],
      sourcesUnavailable: [],
      warnings: [],
      provenance: "windows-native",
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
        targetVersion: "5",
        installPath: "C:\\Program Files\\BlueStacks_nxt",
        category: "CONFIRMED",
        confidence: "OBSERVED",
        observations: [],
        conflicts: [],
        registryKey: "BlueStacks_nxt",
        discoveredAt: "2026-10-01T10:00:02.000Z",
        source: "windows-native",
        limitations: [],
      },
      {
        evidenceId: "scan-1:emulator:msi-5:0",
        scanId: "scan-1",
        family: "msi-5",
        productName: "MSI App Player 5",
        observedVersion: "5.4.100.1054",
        normalizedVersion: { major: 5, minor: 4, build: 100, revision: 1054 },
        versionMatch: "MATCH",
        targetVersion: "5",
        installPath: "C:\\Program Files\\BlueStacks_msi5",
        category: "CONFIRMED",
        confidence: "OBSERVED",
        observations: [],
        conflicts: [],
        registryKey: "BlueStacks_msi5",
        discoveredAt: "2026-10-01T10:00:02.000Z",
        source: "windows-native",
        limitations: [],
      },
    ],
    count: 2,
  };
}

function emulatorFilePageFixture(): EmulatorFilePage {
  return {
    files: [
      {
        evidenceId: "scan-1:ef:0",
        scanId: "scan-1",
        installationEvidenceId: "scan-1:emulator:bluestacks-5:0",
        family: "bluestacks-5",
        relativePath: "BlueStacks.exe",
        fileName: "BlueStacks.exe",
        fileExtension: ".exe",
        path: "C:\\Program Files\\BlueStacks_nxt\\BlueStacks.exe",
        pathValidation: "WITHIN_ROOT",
        exists: true,
        isRegularFile: true,
        fileSizeBytes: 4096,
        createdAt: "2026-10-01T00:00:00.000Z",
        modifiedAt: "2026-10-02T00:00:00.000Z",
        hash: { algorithm: "sha256", value: "d".repeat(64), state: "COMPUTED" },
        signature: {
          status: "VALID",
          method: "windows-authenticode",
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
        collectionMethod: "windows-authenticode-sha256",
        source: "windows-native",
        limitations: [],
      },
    ],
    count: 1,
    limit: 200,
    offset: 0,
  };
}

function investigationFixture() {
  return {
    reportId: "report:scan-1:v1",
    scanId: "scan-1",
    reportSchemaVersion: 1,
    status: "PARTIAL" as const,
    createdAt: "2026-10-20T10:00:00.000Z",
    scanStartedAt: "2026-10-20T09:59:00.000Z",
    scanCompletedAt: "2026-10-20T10:01:00.000Z",
    scanStatus: "COMPLETED_WITH_WARNINGS",
    executiveSummary: {
      summary: "The scan completed with no deterministic findings and two recorded limitations.",
      completeness: "PARTIAL" as const,
      majorLimitations: ["A scheduled-task cap was reached."],
      aiAnalysisAvailable: false,
      deterministicFindingCount: 0,
    },
    scanCoverage: {
      modulesAttempted: ["process-inventory"],
      modulesCompleted: ["process-inventory"],
      modulesPartiallyCompleted: ["startup-persistence"],
      modulesSkipped: [],
      modulesUnavailable: [],
      modulesFailed: [],
      modulesCancelled: [],
      unavailableSources: ["startup-persistence: PARTIAL"],
      aiOmittedCategories: [],
      aiOmittedEvidenceCount: 0,
    },
    deterministicFindings: [],
    integrityAnalysis: {
      baselineAvailable: false,
      baselineStatus: null,
      baselineReferenceCount: 0,
      verifiedMatches: 0,
      verifiedMismatches: 0,
      unverifiedFiles: 0,
      inconclusiveComparisons: 0,
      conflictingReferences: 0,
      limitations: [],
    },
    historicalChanges: {
      previousScanId: null,
      previousCompletedAt: null,
      comparisonStatus: "NO_HISTORY",
      comparisonAvailable: false,
      changes: [],
      changesNotEvaluated: [],
      scopeDifferences: [],
      missingHistoricalEvidence: ["No previous completed scan is available for this scan."],
    },
    aiInterpretations: [],
    unresolvedQuestions: ["Which checks were affected by startup-persistence (PARTIAL)?"],
    methodology: {
      collectionMethods: ["Read-only Windows process inventory."],
      detectionCoverage: [],
      unsupportedChecks: [],
      evidenceSelectionLimitations: ["No AI analysis was requested for this scan."],
      aiProvider: null,
      aiModel: null,
      aiPromptVersion: null,
    },
    finalSummary: {
      established: ["1 scan module completed successfully."],
      uncertain: ["startup-persistence: PARTIAL"],
      investigateNext: ["Repeat the startup-persistence check."],
    },
  };
}

function securityFixture(overrides: Partial<SecurityOverview> = {}): SecurityOverview {
  const observations = [
    {
      observationId: "sec-1",
      scanId: "scan-1",
      category: "DEFENDER_REAL_TIME_PROTECTION" as const,
      label: "Real-time protection enabled",
      value: "true",
      valueStatus: "OBSERVED",
      source: "defender-status" as const,
      completeness: "COMPLETE" as const,
      collectedAt: "2026-10-01T10:00:07.000Z",
      detail: null,
      limitations: [],
    },
    {
      observationId: "sec-2",
      scanId: "scan-1",
      category: "ANTIVIRUS_PRODUCT" as const,
      label: "Antivirus product (Microsoft Defender)",
      value: "Microsoft Defender",
      valueStatus: "OBSERVED",
      source: "security-center" as const,
      completeness: "COMPLETE" as const,
      collectedAt: "2026-10-01T10:00:07.000Z",
      detail: "Windows Security Center providerState=397568",
      limitations: [],
    },
    {
      observationId: "sec-3",
      scanId: "scan-1",
      category: "DEFENDER_EXCLUSION" as const,
      label: "Excluded path",
      value: "%USERPROFILE%\\Tools",
      valueStatus: "OBSERVED",
      source: "defender-preferences" as const,
      completeness: "COMPLETE" as const,
      collectedAt: "2026-10-01T10:00:07.000Z",
      detail: "Defender exclusion type: path",
      limitations: [],
    },
  ];
  return {
    posture: {
      scanId: "scan-1",
      status: "COMPLETED",
      platform: "win32",
      source: "windows-native",
      scannerVersion: "1.0.0",
      inspectedAt: "2026-10-01T10:00:07.000Z",
      sources: [
        { source: "defender-status", status: "AVAILABLE", detail: null },
        { source: "defender-preferences", status: "AVAILABLE", detail: null },
        { source: "security-center", status: "AVAILABLE", detail: null },
      ],
      observationsCount: observations.length,
      exclusionCount: 1,
      warnings: [],
      limitations: ["Security posture is read-only provider data."],
    },
    observations,
    count: observations.length,
    limit: 200,
    offset: 0,
    ...overrides,
  };
}

function startupFixture(overrides: Partial<StartupOverview> = {}): StartupOverview {
  const entries = [
    {
      entryId: "startup-1",
      scanId: "scan-1",
      source: "registry-hkcu-run" as const,
      category: "REGISTRY_RUN" as const,
      entryType: "REGISTRY_VALUE" as const,
      name: "Steam",
      location: "HKCU Run",
      command: '"C:\\Program Files\\Steam\\steam.exe" -silent',
      executablePath: "C:\\Program Files\\Steam\\steam.exe",
      arguments: "-silent",
      workingDirectory: null,
      targetScope: "LOCAL_ABSOLUTE" as const,
      parseStatus: "PARSED" as const,
      collectionStatus: "COLLECTED" as const,
      enabled: null,
      triggerSummary: null,
      fileSizeBytes: null,
      modifiedAt: null,
      sourceApi: "PowerShell/Registry",
      collectedAt: "2026-10-01T10:00:07.000Z",
      limitations: [],
    },
    {
      entryId: "startup-2",
      scanId: "scan-1",
      source: "startup-folder-user" as const,
      category: "STARTUP_FOLDER" as const,
      entryType: "SHORTCUT" as const,
      name: "Broken.lnk",
      location: "Per-user Startup folder",
      command: null,
      executablePath: null,
      arguments: null,
      workingDirectory: null,
      targetScope: "UNRESOLVED" as const,
      parseStatus: "UNRESOLVED" as const,
      collectionStatus: "BROKEN" as const,
      enabled: null,
      triggerSummary: null,
      fileSizeBytes: 120,
      modifiedAt: "2026-09-01T10:00:00.000Z",
      sourceApi: "PowerShell/StartupFolder",
      collectedAt: "2026-10-01T10:00:07.000Z",
      limitations: ["Shortcut target is empty or unreadable."],
    },
    {
      entryId: "startup-3",
      scanId: "scan-1",
      source: "registry-hklm-run" as const,
      category: "REGISTRY_RUN" as const,
      entryType: "REGISTRY_VALUE" as const,
      name: "SuspiciousName",
      location: "HKLM Run",
      command: "C:\\Program Files\\Space Path\\agent.exe",
      executablePath: null,
      arguments: "C:\\Program Files\\Space Path\\agent.exe",
      workingDirectory: null,
      targetScope: "UNRESOLVED" as const,
      parseStatus: "UNRESOLVED" as const,
      collectionStatus: "PARTIAL" as const,
      enabled: null,
      triggerSummary: null,
      fileSizeBytes: null,
      modifiedAt: null,
      sourceApi: "PowerShell/Registry",
      collectedAt: "2026-10-01T10:00:07.000Z",
      limitations: ["The command was preserved as untrusted text."],
    },
  ];
  return {
    inspection: {
      scanId: "scan-1",
      status: "PARTIAL",
      platform: "win32",
      source: "windows-native",
      scannerVersion: "1.0.0",
      inspectedAt: "2026-10-01T10:00:07.000Z",
      sources: [
        { source: "registry-hkcu-run", status: "AVAILABLE", detail: null },
        { source: "registry-hkcu-runonce", status: "AVAILABLE", detail: null },
        { source: "registry-hklm-run", status: "AVAILABLE", detail: null },
        { source: "registry-hklm-runonce", status: "AVAILABLE", detail: null },
        { source: "registry-hklm-wow64-run", status: "NOT_SUPPORTED", detail: null },
        { source: "registry-hklm-wow64-runonce", status: "NOT_SUPPORTED", detail: null },
        { source: "startup-folder-user", status: "ACCESS_DENIED", detail: "Access is denied." },
        { source: "startup-folder-common", status: "AVAILABLE", detail: null },
        { source: "scheduled-tasks", status: "AVAILABLE", detail: null },
      ],
      entryCount: entries.length,
      warnings: [
        {
          code: "STARTUP_SOURCE_ACCESS_DENIED",
          message: "The per-user Startup folder could not be read.",
          occurrences: 1,
        },
      ],
      limitations: ["At least one startup source was inaccessible."],
    },
    entries,
    count: entries.length,
    limit: 200,
    offset: 0,
    ...overrides,
  };
}

function integrityFinding(): Finding {
  return {
    ...findingFixture(),
    findingId: "finding-integrity",
    ruleId: "integrity-verified-mismatch",
    category: "file_integrity",
    title: "File differs from a trusted reference: HD-Player.exe",
    severity: "medium",
    integrity: {
      classification: "INTEGRITY_MISMATCH",
      confidence: "HIGH",
      baselineReferenceId: "fixture-bluestacks-5.4-hd-player",
      observedFacts: ["Path validation: WITHIN_ROOT"],
      referenceFacts: ["Expected SHA-256: aaaa"],
      recommendedNextStep: "Verify the installed build against the vendor reference.",
      updatePossible: false,
    },
  };
}

function evidenceRow(): ProcessEvidence {
  return {
    evidenceId: "ev-1",
    scanId: "scan-1",
    processId: 42,
    parentProcessId: { value: 4, status: "OBSERVED" },
    processName: { value: "svchost.exe", status: "OBSERVED" },
    executablePath: { value: "C:\\Users\\nik\\AppData\\Local\\Temp\\svchost.exe", status: "OBSERVED" },
    processStartTime: { value: "2026-10-01T09:00:00.000Z", status: "OBSERVED" },
    collectionTimestamp: "2026-10-01T10:00:05.000Z",
    executable: {
      evidenceId: "ev-1-exe",
      path: "C:\\Users\\nik\\AppData\\Local\\Temp\\svchost.exe",
      fileSizeBytes: { value: 2048, status: "OBSERVED" },
      createdAt: { value: "2026-01-01T00:00:00.000Z", status: "OBSERVED" },
      modifiedAt: { value: "2026-01-02T00:00:00.000Z", status: "OBSERVED" },
      sha256: { value: "a".repeat(64), status: "OBSERVED" },
      signature: { status: "UNSIGNED", method: "windows-authenticode", signerName: null },
      limitations: [],
    },
    source: "windows-native",
    limitations: [],
  };
}

function reportFixture(overrides: Partial<ScanReport> = {}): ScanReport {
  return {
    generatedAt: "2026-10-01T10:00:12.000Z",
    job: job(),
    findings: [findingFixture()],
    risk: {
      basis: "heuristic",
      score: 44,
      band: "ELEVATED",
      factors: [
        {
          id: "masquerading-system-binary",
          label: "System binary name outside System32",
          occurrences: 1,
          points: 25,
        },
        {
          id: "unsigned-executable-user-location",
          label: "Unsigned executable in user-writable location",
          occurrences: 2,
          points: 19,
        },
      ],
    },
    stats: {
      evidenceRecords: 2,
      evidenceTruncated: false,
      signatures: { valid: 0, unsigned: 2, invalid: 0, unknown: 0, unavailable: 0, notChecked: 0 },
      hashes: { present: 2, missing: 0 },
      paths: { withPath: 2, withoutPath: 0, system: 0, userWritable: 2, temp: 1, other: 0 },
    },
    ...overrides,
  };
}

function makeClient() {
  return {
    getCapabilities: vi.fn(),
    startScan: vi.fn(),
    getScan: vi.fn().mockResolvedValue(job()),
    listScans: vi.fn().mockResolvedValue([] as ScanJob[]),
    cancelScan: vi.fn(),
    getEvidence: vi.fn().mockResolvedValue({ evidence: [evidenceRow()], count: 1, limit: 50, offset: 0 }),
    getFindings: vi.fn().mockResolvedValue([findingFixture()]),
    getEmulators: vi.fn().mockResolvedValue(emulatorOverviewFixture()),
    getEmulatorFiles: vi.fn().mockResolvedValue(emulatorFilePageFixture()),
    getIntegrity: vi.fn().mockResolvedValue(integrityFixture()),
    getSecurity: vi.fn().mockResolvedValue(securityFixture()),
    getStartup: vi.fn().mockResolvedValue(startupFixture()),
    getHistory: vi.fn().mockResolvedValue({
      comparison: null,
      changes: [],
      count: 0,
      limit: 100,
      offset: 0,
    }),
    getModules: vi.fn().mockResolvedValue({
      modules: [],
      summary: {
        total: 0,
        completed: 0,
        partial: 0,
        skipped: 0,
        unavailable: 0,
        failed: 0,
        pending: 0,
        running: 0,
        cancelled: 0,
      },
    }),
    getAnalyses: vi.fn().mockResolvedValue({
      analyses: [],
      count: 0,
      limit: 20,
      offset: 0,
    }),
    runAnalysis: vi.fn(),
    getOverview: vi.fn().mockResolvedValue({
      latestScan: null,
      coverage: { total: 0, complete: 0, partial: 0, missing: 0, failed: 0, requiredMissing: 0 },
      findingsBySeverity: {},
      findingsTotal: 0,
      incompleteChecks: 0,
      collectionFailures: 0,
      baselineComparison: null,
      recentScans: [],
    }),
    getCoverage: vi.fn().mockResolvedValue({
      coverage: [],
      summary: { total: 0, complete: 0, partial: 0, missing: 0, failed: 0, requiredMissing: 0 },
      gameProfile: null,
    }),
    listScansFiltered: vi.fn().mockResolvedValue([]),
    getBaselineComparison: vi.fn().mockResolvedValue(null),
    getInvestigationReport: vi.fn().mockResolvedValue(investigationFixture()),
    getInvestigationReportMarkdown: vi.fn().mockResolvedValue(""),
    getScanEvents: vi.fn().mockResolvedValue({ events: [], nextAfter: null }),
    getScanReport: vi.fn().mockResolvedValue(reportFixture()),
  };
}

function renderEvidence(client: ReturnType<typeof makeClient>, scanId: string | null) {
  return render(
    <EvidenceView
      scanId={scanId}
      client={client as unknown as ScannerClient}
      pollIntervalMs={10}
    />,
  );
}

async function openDetails() {
  await screen.findByTestId("evidence-risk-score");
  fireEvent.click(await screen.findByTestId("evidence-details-toggle"));
  await screen.findByTestId("evidence-details-body");
}

describe("EvidenceView browser", () => {
  it("opens the newest recorded scan automatically", async () => {
    const client = makeClient();
    client.listScans.mockResolvedValue([job({ scanId: "scan-a" }), job({ scanId: "scan-b" })]);
    renderEvidence(client, null);

    await screen.findByTestId("evidence-risk-score", undefined, { timeout: 5000 });
    expect(client.getScanReport).toHaveBeenCalledWith("scan-a");
    expect(window.location.hash).toBe("#evidence/scan-a");
    expect(screen.getByRole("button", { name: "Recorded scan" }).textContent).toContain("scan-a");
  });

  it("switches the whole browser to another scan from the picker", async () => {
    const client = makeClient();
    client.listScans.mockResolvedValue([job({ scanId: "scan-a" }), job({ scanId: "scan-b" })]);
    renderEvidence(client, null);

    await screen.findByTestId("evidence-risk-score");
    fireEvent.click(screen.getByRole("button", { name: "Recorded scan" }));
    fireEvent.click(await screen.findByRole("option", { name: /scan-b/ }));

    await waitFor(() => expect(client.getScanReport).toHaveBeenCalledWith("scan-b"));
    expect(window.location.hash).toBe("#evidence/scan-b");
  });

  it("shows an honest empty state when no scans exist", async () => {
    const client = makeClient();
    renderEvidence(client, null);

    await screen.findByText("No scans recorded yet. Start the first trace from the home screen.");
    expect(screen.queryByTestId("evidence-risk-score")).toBeNull();
  });

  it("surfaces history failures and recovers on retry", async () => {
    const client = makeClient();
    client.listScans
      .mockRejectedValueOnce(new ScannerApiError("BACKEND_UNREACHABLE", 0, "down"))
      .mockResolvedValue([job({ scanId: "scan-a" })]);
    renderEvidence(client, null);

    await screen.findByText(/Could not load scan history./);
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));

    await screen.findByTestId("evidence-risk-score");
    expect(client.getScanReport).toHaveBeenCalledWith("scan-a");
  });
});

describe("EvidenceView report", () => {
  it("opens with a simple hacker verdict and does not mount the detail panels yet", async () => {
    const client = makeClient();
    renderEvidence(client, "scan-1");

    const risk = await screen.findByTestId("evidence-risk-score");
    expect(risk.textContent).toContain("44");
    expect(risk.textContent).toContain("/100");
    expect(risk.textContent).not.toContain("%");
    expect(screen.getByTestId("evidence-verdict-title").textContent).toBe("Hacker signs found");
    expect(screen.getByText("Integrity risk score")).toBeTruthy();
    expect(screen.getAllByText("Elevated").length).toBeGreaterThan(0);
    expect(screen.getByText("Top signals")).toBeTruthy();
    expect(screen.getByText("svchost.exe runs outside System32")).toBeTruthy();
    expect(screen.getByText("Processes scanned")).toBeTruthy();
    expect(screen.getByText("Evidence records")).toBeTruthy();
    expect(client.getScanReport).toHaveBeenCalledWith("scan-1");

    // The heavy panels fetch on mount, so none of them may run until the
    // reader opens Technical details.
    expect(client.getEmulators).not.toHaveBeenCalled();
    expect(client.getSecurity).not.toHaveBeenCalled();
    expect(client.getStartup).not.toHaveBeenCalled();
    expect(client.getIntegrity).not.toHaveBeenCalled();
    expect(client.getModules).not.toHaveBeenCalled();
    expect(client.getFindings).not.toHaveBeenCalled();
    expect(client.getEvidence).not.toHaveBeenCalled();
    expect(client.getOverview).not.toHaveBeenCalled();
    expect(client.getInvestigationReport).not.toHaveBeenCalled();
  });

  it("says clearly when the scan found no hacker signs", async () => {
    const client = makeClient();
    client.getScanReport.mockResolvedValue(
      reportFixture({
        findings: [],
        risk: { basis: "heuristic", score: 0, band: "LOW", factors: [] },
        job: job({ findingsCount: 0 }),
      }),
    );
    renderEvidence(client, "scan-1");

    expect((await screen.findByTestId("evidence-verdict-title")).textContent).toBe(
      "No hacker signs found",
    );
    expect(screen.getByText("This scan did not record any suspicious findings.")).toBeTruthy();
    expect(screen.getByText("No suspicious signals were recorded.")).toBeTruthy();
    expect(screen.getByTestId("evidence-risk-score").textContent).toContain("0");
  });

  it("calls out suspicious signs when the risk band is elevated without a severe finding", async () => {
    const client = makeClient();
    client.getScanReport.mockResolvedValue(
      reportFixture({
        findings: [],
        risk: {
          basis: "heuristic",
          score: 24,
          band: "MODERATE",
          factors: [
            {
              id: "unsigned-executable-user-location",
              label: "Unsigned executable in user-writable location",
              occurrences: 2,
              points: 19,
            },
          ],
        },
        job: job({ findingsCount: 0 }),
      }),
    );
    renderEvidence(client, "scan-1");

    expect((await screen.findByTestId("evidence-verdict-title")).textContent).toBe(
      "Suspicious signs found",
    );
    expect(screen.getByText("Unsigned executable in user-writable location")).toBeTruthy();
    expect(screen.getByText("+19")).toBeTruthy();
  });

  it("does not call unsigned executables hacker signs", async () => {
    const client = makeClient();
    const informational: Finding = {
      ...findingFixture(),
      findingId: "scan-1:if:0",
      ruleId: "integrity-baseline-unavailable",
      category: "file_integrity",
      title: "No verified baseline is available",
      severity: "info",
    };
    const unsigned: Finding = {
      ...findingFixture(),
      findingId: "scan-1:finding:0",
      ruleId: "unsigned-executable-user-location",
      category: "file_integrity",
      title: "Unsigned executable running from a user-writable location: DYNIX TRACE.exe",
      severity: "high",
    };
    client.getScanReport.mockResolvedValue(
      reportFixture({
        findings: [
          informational,
          unsigned,
          { ...unsigned, findingId: "scan-1:finding:1", title: "Unsigned executable running from a user-writable location: opencode-pty.exe" },
        ],
        risk: {
          basis: "heuristic",
          score: 24,
          band: "MODERATE",
          factors: [
            {
              id: "unsigned-executable-user-location",
              label: "Unsigned or invalidly signed executable in a user-writable location",
              occurrences: 2,
              points: 24,
            },
          ],
        },
        job: job({ findingsCount: 3, status: "COMPLETED_WITH_WARNINGS" }),
      }),
    );
    renderEvidence(client, "scan-1");

    expect((await screen.findByTestId("evidence-verdict-title")).textContent).toBe(
      "Suspicious signs found",
    );
    expect(screen.getByTestId("evidence-verdict-title").textContent).not.toBe(
      "Hacker signs found",
    );
  });

  it("stays clean when the only finding is an informational baseline notice", async () => {
    const client = makeClient();
    client.getScanReport.mockResolvedValue(
      reportFixture({
        findings: [
          {
            ...findingFixture(),
            findingId: "scan-1:if:0",
            ruleId: "integrity-baseline-unavailable",
            category: "file_integrity",
            title: "No verified baseline is available",
            severity: "info",
          },
        ],
        risk: { basis: "heuristic", score: 0, band: "LOW", factors: [] },
        job: job({ findingsCount: 1 }),
      }),
    );
    renderEvidence(client, "scan-1");

    expect((await screen.findByTestId("evidence-verdict-title")).textContent).toBe(
      "No hacker signs found",
    );
  });

  it("loads the full technical details only after expanding the toggle", async () => {
    const client = makeClient();
    renderEvidence(client, "scan-1");
    await screen.findByTestId("evidence-risk-score");

    const toggle = screen.getByTestId("evidence-details-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Trace metadata")).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    expect(screen.getByText("System binary name outside System32")).toBeTruthy();
    expect(screen.getByText("+25")).toBeTruthy();
    expect(screen.getByText("Unsigned executable in user-writable location")).toBeTruthy();
    expect(screen.getByText("×2")).toBeTruthy();
    expect(screen.getByText("Not checked")).toBeTruthy();
    expect(screen.getByText("Hashed")).toBeTruthy();
    expect(screen.getByText("User-writable")).toBeTruthy();
    expect(screen.getByText("Trace metadata")).toBeTruthy();
    expect(screen.getByText("Started")).toBeTruthy();
    expect(await screen.findByText("svchost.exe")).toBeTruthy();
    expect(client.getEmulators).toHaveBeenCalledWith("scan-1");
    expect(
      screen.getByText(
        "Heuristic score out of 100 from recorded evidence — not a percentage, probability or verdict. Findings are signals for human review.",
      ),
    ).toBeTruthy();

    // Collapsing unmounts the panels again and does not re-render them.
    fireEvent.click(toggle);
    expect(screen.queryByText("Trace metadata")).toBeNull();
  });

  it("reports only determinate signature results as a determined percentage", async () => {
    const client = makeClient();
    client.getScanReport.mockResolvedValue(
      reportFixture({
        stats: {
          evidenceRecords: 4,
          evidenceTruncated: false,
          signatures: { valid: 0, unsigned: 0, invalid: 0, unknown: 3, unavailable: 1, notChecked: 0 },
          hashes: { present: 4, missing: 0 },
          paths: { withPath: 4, withoutPath: 0, system: 0, userWritable: 4, temp: 0, other: 0 },
        },
      }),
    );
    renderEvidence(client, "scan-1");

    await screen.findByTestId("evidence-risk-score");
    await openDetails();
    // No signature status was established, so the tile must not claim that
    // anything was checked.
    expect(screen.getByText("0% signature status determined")).toBeTruthy();
  });

  it("copies the report JSON to the clipboard", async () => {
    const client = makeClient();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    renderEvidence(client, "scan-1");

    await screen.findByTestId("evidence-risk-score");
    fireEvent.click(screen.getByTestId("evidence-copy-json"));

    await screen.findByText("Copied");
    expect(writeText).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(writeText.mock.calls[0][0] as string) as ScanReport;
    expect(payload.risk.basis).toBe("heuristic");
    expect(payload.risk.score).toBe(44);
  });

  it("offers a JSON download built from the report payload", async () => {
    const client = makeClient();
    const createObjectURL = vi.fn(() => "blob:mock");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    renderEvidence(client, "scan-1");

    await screen.findByTestId("evidence-risk-score");
    fireEvent.click(screen.getByTestId("evidence-export-json"));

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock");
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  it("renders baseline availability, comparison summary and assessment details", async () => {
    const client = makeClient();
    client.getFindings.mockResolvedValue([integrityFinding()]);
    renderEvidence(client, "scan-1");

    await openDetails();
    await screen.findByTestId("integrity-overview");
    expect(await screen.findByText("Verified reference available")).toBeTruthy();
    expect(screen.getByText("1 file assessed against the reference set")).toBeTruthy();
    expect(screen.getByText("HD-Player.exe")).toBeTruthy();
    expect(screen.getByText(/Deterministic comparison with version-aware references/)).toBeTruthy();
    expect(
      screen.getAllByText("Verify the installed build against the vendor reference.").length,
    ).toBeGreaterThan(0);

    fireEvent.click(screen.getByText("Evidence & caveats"));
    expect(screen.getByText("Path validation: WITHIN_ROOT")).toBeTruthy();
    expect(screen.getByText("Expected SHA-256: aaaa")).toBeTruthy();
    expect(screen.getByText(/A legitimate software update may have replaced this component./)).toBeTruthy();
  });

  it("renders emulator discovery, file evidence and coverage from backend data", async () => {
    const client = makeClient();
    renderEvidence(client, "scan-1");
    await openDetails();

    await screen.findByTestId("emulator-evidence");
    await waitFor(() => expect(client.getEmulators).toHaveBeenCalledWith("scan-1"));
    expect(client.getEmulatorFiles).toHaveBeenCalledWith("scan-1", { limit: 200, offset: 0 });
    expect((await screen.findAllByText("BlueStacks 5")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText("MSI App Player 5")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("MSI App Player 4").length).toBeGreaterThan(0);
    expect(screen.getAllByText("5.x").length).toBeGreaterThan(0);
    expect(screen.getAllByText("4.x").length).toBeGreaterThan(0);
    expect(screen.getByText("C:\\Program Files\\BlueStacks_nxt")).toBeTruthy();
    expect(screen.getByText("C:\\Program Files\\BlueStacks_msi5")).toBeTruthy();
    expect(screen.getByText("BlueStacks.exe")).toBeTruthy();
    expect(screen.getAllByText("4 processes").length).toBeGreaterThan(0);
    expect(screen.getByText("2 installations")).toBeTruthy();
    expect(screen.getByText("1 file · 1 hashed")).toBeTruthy();

    fireEvent.click(screen.getByText("BlueStacks.exe"));
    expect(screen.getByText(/d{64}/)).toBeTruthy();
  });

  it("marks coverage partial when the scan recorded warnings", async () => {
    const client = makeClient();
    client.getScanReport.mockResolvedValue(
      reportFixture({
        job: job({
          status: "COMPLETED_WITH_WARNINGS",
          warnings: [{ code: "EMULATOR_FILE_ACCESS_DENIED", message: "denied", occurrences: 1 }],
        }),
      }),
    );
    renderEvidence(client, "scan-1");
    await openDetails();

    await screen.findByTestId("emulator-evidence");
    expect(await screen.findByText("Partial — review warnings")).toBeTruthy();
  });

  it("keeps file evidence visible when discovery loading fails", async () => {
    const client = makeClient();
    client.getEmulators.mockRejectedValue(
      new ScannerApiError("BACKEND_UNREACHABLE", 0, "discovery down"),
    );
    renderEvidence(client, "scan-1");
    await openDetails();

    await screen.findByTestId("emulator-evidence");
    expect(await screen.findByText("Could not load emulator discovery.")).toBeTruthy();
    expect(await screen.findByText("BlueStacks.exe")).toBeTruthy();
  });

  it("renders real Defender observations and exclusions from the backend", async () => {
    const client = makeClient();
    renderEvidence(client, "scan-1");
    await openDetails();

    const panel = await screen.findByTestId("security-posture");
    // The panel fetches on mount, so the call is awaited explicitly: the
    // panel element can exist before its request has been issued.
    await waitFor(() =>
      expect(client.getSecurity).toHaveBeenCalledWith("scan-1", { limit: 200, offset: 0 }),
    );
    expect(await within(panel).findByText("Real-time protection enabled")).toBeTruthy();
    expect(within(panel).getByText("Enabled")).toBeTruthy();
    expect(within(panel).getByText("Microsoft Defender")).toBeTruthy();
    expect(within(panel).getByText("%USERPROFILE%\\Tools")).toBeTruthy();
    expect(within(panel).getByText("1 exclusion observed")).toBeTruthy();
    expect(within(panel).getByText("Inspected")).toBeTruthy();
  });

  it("reports partial security inspection without treating it as disabled protection", async () => {
    const client = makeClient();
    const base = securityFixture();
    client.getSecurity.mockResolvedValue({
      ...base,
      posture: {
        ...base.posture!,
        status: "PARTIAL",
        sources: [
          { source: "defender-status", status: "AVAILABLE", detail: null },
          {
            source: "defender-preferences",
            status: "ACCESS_DENIED",
            detail: "Access is denied.",
          },
          { source: "security-center", status: "AVAILABLE", detail: null },
        ],
        warnings: [
          {
            code: "SECURITY_SOURCE_ACCESS_DENIED",
            message: "Defender exclusions could not be read with the current permissions.",
            occurrences: 1,
          },
        ],
      },
    });
    renderEvidence(client, "scan-1");
    await openDetails();

    const panel = await screen.findByTestId("security-posture");
    expect(await within(panel).findByText("Partially inspected")).toBeTruthy();
    expect(within(panel).getByText("Access denied")).toBeTruthy();
    expect(
      within(panel).getByText(
        "Defender exclusions could not be read with the current permissions.",
      ),
    ).toBeTruthy();
    expect(
      within(panel).getByText(/A missing, denied or unavailable query is not proof/),
    ).toBeTruthy();
  });

  it("shows an honest no-inspection state instead of inferring protection", async () => {
    const client = makeClient();
    client.getSecurity.mockResolvedValue({
      posture: null,
      observations: [],
      count: 0,
      limit: 200,
      offset: 0,
    });
    renderEvidence(client, "scan-1");
    await openDetails();

    const panel = await screen.findByTestId("security-posture");
    expect(
      await within(panel).findByText(
        "Security posture was not inspected for this scan. No protection-state conclusion can be drawn.",
      ),
    ).toBeTruthy();
    expect(within(panel).queryByText("Inspected")).toBeNull();
  });

  it("keeps the security panel's failure isolated with a retry", async () => {
    const client = makeClient();
    client.getSecurity
      .mockRejectedValueOnce(new ScannerApiError("BACKEND_UNREACHABLE", 0, "security down"))
      .mockResolvedValue(securityFixture());
    renderEvidence(client, "scan-1");
    await openDetails();

    const panel = await screen.findByTestId("security-posture");
    expect(await within(panel).findByText("Could not load the security posture.")).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: /Retry/ }));

    expect(await within(panel).findByText("Real-time protection enabled")).toBeTruthy();
  });

  it("shows startup evidence with sources, unresolved commands and broken shortcuts", async () => {
    const client = makeClient();
    renderEvidence(client, "scan-1");
    await openDetails();

    const panel = await screen.findByTestId("startup-persistence");
    expect(await within(panel).findByText("Partially inspected")).toBeTruthy();
    expect(within(panel).getByText("3 entries collected")).toBeTruthy();
    expect(within(panel).getByText("Steam")).toBeTruthy();
    expect(within(panel).getByText("Broken shortcut")).toBeTruthy();
    expect(within(panel).getAllByText("Command unresolved").length >= 1).toBe(true);
    expect(within(panel).getByText("Access denied")).toBeTruthy();
    expect(within(panel).getByText("Access is denied.")).toBeTruthy();
    expect(
      within(panel).getByText("The per-user Startup folder could not be read."),
    ).toBeTruthy();
    expect(within(panel).getByText(/not evidence of cheating/i)).toBeTruthy();
  });

  it("shows an honest no-inspection startup state", async () => {
    const client = makeClient();
    client.getStartup.mockResolvedValue({
      inspection: null,
      entries: [],
      count: 0,
      limit: 200,
      offset: 0,
    });
    renderEvidence(client, "scan-1");
    await openDetails();

    const panel = await screen.findByTestId("startup-persistence");
    expect(
      await within(panel).findByText(
        "Startup evidence was not inspected for this scan. No persistence conclusion can be drawn.",
      ),
    ).toBeTruthy();
    expect(within(panel).queryByText("Inspected")).toBeNull();
  });

  it("keeps the startup panel's failure isolated with a retry", async () => {
    const client = makeClient();
    client.getStartup
      .mockRejectedValueOnce(new ScannerApiError("BACKEND_UNREACHABLE", 0, "startup down"))
      .mockResolvedValue(startupFixture());
    renderEvidence(client, "scan-1");
    await openDetails();

    const panel = await screen.findByTestId("startup-persistence");
    expect(await within(panel).findByText("Could not load startup evidence.")).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: /Retry/ }));

    expect(await within(panel).findByText("Steam")).toBeTruthy();
  });

  it("states clearly when no baseline comparison exists", async () => {
    const client = makeClient();
    client.getIntegrity.mockResolvedValue({
      baseline: null,
      assessments: [],
      count: 0,
      limit: 200,
      offset: 0,
      summary: {
        filesAssessed: 0,
        matches: 0,
        mismatches: 0,
        updateMismatches: 0,
        unverified: 0,
        signatureAnomalies: 0,
        missingExpected: 0,
        conflicts: 0,
        insufficientEvidence: 0,
        collectionWarnings: 0,
      },
    });
    renderEvidence(client, "scan-1");
    await openDetails();

    await screen.findByTestId("integrity-overview");
    expect(
      await screen.findByText(
        "No baseline comparison was recorded for this scan. File hashes and signatures remain informational only.",
      ),
    ).toBeTruthy();
  });

  it("shows a not-found state for unknown scans", async () => {
    const client = makeClient();
    client.getScanReport.mockRejectedValue(new ScannerApiError("SCAN_NOT_FOUND", 404, "No scan."));
    renderEvidence(client, "scan-missing");

    await screen.findByText("Scan not found");
    expect(screen.getByText("This scan does not exist on the local backend.")).toBeTruthy();
  });

  it("surfaces report failures and recovers on retry", async () => {
    const client = makeClient();
    client.getScanReport
      .mockRejectedValueOnce(new ScannerApiError("BACKEND_UNREACHABLE", 0, "down"))
      .mockResolvedValue(reportFixture());
    renderEvidence(client, "scan-1");

    await screen.findByTestId("evidence-error");
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));

    expect(await screen.findByTestId("evidence-risk-score")).toBeTruthy();
  });

  it("marks a running scan as partial and refetches the report once it completes", async () => {
    const client = makeClient();
    const running = job({
      scanId: "scan-live",
      status: "RUNNING",
      completedAt: null,
      progress: { stage: "INSPECTING_EXECUTABLES", stageIndex: 4, totalStages: 7 },
    });
    let terminal = false;
    client.getScan.mockImplementation(async () => (terminal ? job({ scanId: "scan-live" }) : running));
    client.getScanReport.mockImplementation(async () =>
      reportFixture({ job: terminal ? job({ scanId: "scan-live" }) : running }),
    );

    renderEvidence(client, "scan-live");

    await screen.findByText("This scan is still running — results keep settling until it completes.");
    expect(screen.getByRole("link", { name: /Watch live in console/ })).toBeTruthy();

    terminal = true;
    await waitFor(
      () => expect(screen.queryByText(/still running/)).toBeNull(),
      { timeout: 3000 },
    );
    expect(client.getScanReport.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
