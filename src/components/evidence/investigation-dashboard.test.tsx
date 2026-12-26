import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import InvestigationDashboard from "@/components/evidence/investigation-dashboard";
import ScanHistoryPanel from "@/components/evidence/scan-history";
import type { ScannerClient } from "@/lib/scanner-api";

afterEach(() => {
  vi.clearAllMocks();
});

function overview() {
  return {
    latestScan: {
      scanId: "scan-1",
      status: "COMPLETED_WITH_WARNINGS" as const,
      platform: "win32",
      scannerVersion: "0.1.0",
      collectorProvenance: "windows-native" as const,
      gameProfile: "free_fire" as const,
      progress: null,
      checksAttempted: 10,
      checksCompleted: 10,
      processCount: 231,
      findingsCount: 0,
      warnings: [],
      limitations: [],
      error: null,
      createdAt: "2026-07-20T10:00:00.000Z",
      startedAt: "2026-07-20T10:00:00.000Z",
      completedAt: "2026-07-20T10:01:00.000Z",
    },
    coverage: { total: 6, complete: 4, partial: 1, missing: 1, failed: 0, requiredMissing: 0 },
    findingsBySeverity: {},
    findingsTotal: 0,
    incompleteChecks: 2,
    collectionFailures: 0,
    baselineComparison: null,
    recentScans: [
      {
        scanId: "scan-1",
        status: "COMPLETED_WITH_WARNINGS" as const,
        gameProfile: "free_fire" as const,
        startedAt: "2026-07-20T10:00:00.000Z",
        completedAt: "2026-07-20T10:01:00.000Z",
        processCount: 231,
        findingsCount: 0,
      },
    ],
  };
}

function makeClient() {
  return {
    getOverview: vi.fn().mockResolvedValue(overview()),
    getCoverage: vi.fn().mockResolvedValue({
      coverage: [
        {
          sourceId: "process-inventory",
          label: "Windows process inventory",
          status: "COMPLETE" as const,
          required: true,
          startedAt: null,
          completedAt: null,
          durationMs: null,
          evidenceCount: 231,
          failureReason: null,
          limitations: [],
          details: {},
        },
        {
          sourceId: "emulator-file-integrity",
          label: "Emulator core file integrity",
          status: "UNAVAILABLE" as const,
          required: false,
          startedAt: null,
          completedAt: null,
          durationMs: null,
          evidenceCount: 0,
          failureReason: "No emulator file could be inspected because no installation has a confirmed path.",
          limitations: [],
          details: {},
        },
      ],
      summary: { total: 2, complete: 1, partial: 0, missing: 1, failed: 0, requiredMissing: 0 },
      gameProfile: "free_fire" as const,
    }),
    getBaselineComparison: vi.fn().mockResolvedValue(null),
    listScansFiltered: vi.fn().mockResolvedValue([]),
  };
}

describe("Phase 4D investigation dashboard", () => {
  it("shows the real overview values from the backend", async () => {
    const client = makeClient();
    render(
      <InvestigationDashboard client={client as unknown as ScannerClient} scanId="scan-1" />,
    );

    expect(await screen.findByTestId("investigation-dashboard")).toBeTruthy();
    expect(screen.getAllByText("free_fire").length).toBeGreaterThan(0);
    expect(screen.getAllByText("COMPLETED_WITH_WARNINGS").length).toBeGreaterThan(0);
  });

  it("shows the coverage of the selected scan, not of the latest scan", async () => {
    const client = makeClient();
    render(
      <InvestigationDashboard client={client as unknown as ScannerClient} scanId="scan-1" />,
    );

    // The overview carries the latest scan (4/6); the coverage list beside the
    // tile describes the selected scan (1/2). The tile must match the list.
    expect(await screen.findByTestId("coverage-list")).toBeTruthy();
    expect(screen.getByText("1/2")).toBeTruthy();
    expect(screen.queryByText("4/6")).toBeNull();
  });

  it("lists the evidence coverage with an honest status and reason", async () => {
    const client = makeClient();
    render(
      <InvestigationDashboard client={client as unknown as ScannerClient} scanId="scan-1" />,
    );

    const coverage = await screen.findByTestId("coverage-list");
    expect(coverage.textContent).toContain("Windows process inventory");
    expect(coverage.textContent).toContain("COMPLETE");
    expect(coverage.textContent).toContain("UNAVAILABLE");
    expect(coverage.textContent).toContain("no installation has a confirmed path");
  });

  it("states that no baseline exists instead of inventing a comparison", async () => {
    const client = makeClient();
    render(
      <InvestigationDashboard client={client as unknown as ScannerClient} scanId="scan-1" />,
    );

    expect(await screen.findByTestId("baseline-empty")).toBeTruthy();
    expect(client.getBaselineComparison).toHaveBeenCalledWith("scan-1");
  });

  it("reports a dashboard failure instead of showing empty statistics", async () => {
    const client = makeClient();
    client.getOverview.mockRejectedValue(new Error("backend down"));
    render(
      <InvestigationDashboard client={client as unknown as ScannerClient} scanId="scan-1" />,
    );

    expect(await screen.findByTestId("dashboard-error")).toBeTruthy();
  });
});

describe("Phase 4D scan history", () => {
  it("shows an honest empty state when no scan matches", async () => {
    const client = makeClient();
    render(<ScanHistoryPanel client={client as unknown as ScannerClient} />);

    expect(await screen.findByTestId("history-empty")).toBeTruthy();
  });

  it("sends the profile, status and search filters to the backend", async () => {
    const client = makeClient();
    render(<ScanHistoryPanel client={client as unknown as ScannerClient} />);

    await screen.findByTestId("history-empty");
    fireEvent.change(screen.getByLabelText("Profile"), { target: { value: "bgmi" } });
    fireEvent.change(screen.getByLabelText("Status"), {
      target: { value: "COMPLETED" },
    });
    fireEvent.change(screen.getByLabelText("Search scan id"), {
      target: { value: "scan-9" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() =>
      expect(client.listScansFiltered).toHaveBeenLastCalledWith({
        limit: 50,
        profile: "bgmi",
        status: "COMPLETED",
        search: "scan-9",
      }),
    );
  });
});
