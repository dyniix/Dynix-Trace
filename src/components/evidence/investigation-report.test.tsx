import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import InvestigationReportPanel from "@/components/evidence/investigation-report";
import {
  ScannerApiError,
  type InvestigationReport,
  type ScannerClient,
} from "@/lib/scanner-api";

afterEach(() => {
  vi.clearAllMocks();
});

function report(overrides: Partial<InvestigationReport> = {}): InvestigationReport {
  return {
    reportId: "report:scan-1:v1",
    scanId: "scan-1",
    reportSchemaVersion: 1,
    status: "PARTIAL",
    createdAt: "2026-10-20T10:00:00.000Z",
    scanStartedAt: "2026-10-20T09:59:00.000Z",
    scanCompletedAt: "2026-10-20T10:01:00.000Z",
    scanStatus: "COMPLETED_WITH_WARNINGS",
    executiveSummary: {
      summary: "The scan completed with no deterministic findings and two recorded limitations.",
      completeness: "PARTIAL",
      majorLimitations: ["A scheduled-task cap was reached."],
      aiAnalysisAvailable: false,
      deterministicFindingCount: 0,
    },
    scanCoverage: {
      modulesAttempted: ["process-inventory", "startup-persistence"],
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
    ...overrides,
  };
}

function makeClient(value: InvestigationReport) {
  return {
    getInvestigationReport: vi.fn().mockResolvedValue(value),
    getInvestigationReportMarkdown: vi.fn().mockResolvedValue("# Report"),
  };
}

function renderPanel(client: ReturnType<typeof makeClient>) {
  return render(
    <InvestigationReportPanel client={client as unknown as ScannerClient} scanId="scan-1" />,
  );
}

describe("InvestigationReportPanel", () => {
  it("renders the real backend report with its coverage and limitations", async () => {
    const client = makeClient(report());
    renderPanel(client);

    expect(await screen.findByText(/The scan completed with no deterministic findings/)).toBeTruthy();
    expect(screen.getByText(/report:scan-1:v1/)).toBeTruthy();
    expect(screen.getByTestId("report-coverage")).toBeTruthy();
    expect(screen.getAllByText(/startup-persistence: PARTIAL/).length).toBeGreaterThan(0);
    expect(screen.getByTestId("report-unresolved")).toBeTruthy();
  });

  it("never claims that zero findings means a clean system", async () => {
    const client = makeClient(report());
    renderPanel(client);

    expect(
      await screen.findByText(/This is not proof that the system is clean/),
    ).toBeTruthy();
  });

  it("states that no AI analysis is available instead of showing one", async () => {
    const client = makeClient(report());
    renderPanel(client);

    expect(await screen.findByText(/No AI analysis is available for this scan/)).toBeTruthy();
  });

  it("shows an advisory AI interpretation when the backend returned one", async () => {
    const client = makeClient(
      report({
        executiveSummary: {
          summary: "Summary",
          completeness: "PARTIAL",
          majorLimitations: [],
          aiAnalysisAvailable: true,
          deterministicFindingCount: 0,
        },
        aiInterpretations: [
          {
            analysisId: "analysis-1",
            analysisType: "finding-analysis",
            status: "COMPLETED",
            provider: "custom",
            model: "test-model",
            promptVersion: 1,
            summary: "The observed digest differs; the cause is not established.",
            evidenceIds: ["scan-1:file:0"],
            observations: [],
            alternativeExplanations: [],
            uncertainties: [],
            nextSteps: [],
            advisory: true,
          },
        ],
      }),
    );
    renderPanel(client);

    expect(
      await screen.findByText(/The observed digest differs; the cause is not established/),
    ).toBeTruthy();
    expect(screen.getByText(/Advisory only/)).toBeTruthy();
  });

  it("surfaces a failure with a retry and never shows a fake report", async () => {
    const client = makeClient(report());
    client.getInvestigationReport.mockRejectedValue(
      new ScannerApiError("BACKEND_UNREACHABLE", 0, "Local backend is not reachable."),
    );
    renderPanel(client);

    expect(await screen.findByText(/Could not build the investigation report/)).toBeTruthy();
    expect(screen.queryByTestId("report-body")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    await waitFor(() => expect(client.getInvestigationReport).toHaveBeenCalledTimes(2));
  });

  it("exports the report as Markdown through the backend", async () => {
    const client = makeClient(report());
    renderPanel(client);

    fireEvent.click(await screen.findByRole("button", { name: /Export Markdown/ }));

    await waitFor(() =>
      expect(client.getInvestigationReportMarkdown).toHaveBeenCalledWith("scan-1"),
    );
  });
});
