import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import HistoryChangesPanel from "@/components/evidence/history-changes";
import {
  ScannerApiError,
  type HistoryChange,
  type HistoryComparison,
  type HistoryOverview,
  type ScannerClient,
} from "@/lib/scanner-api";

afterEach(() => {
  vi.clearAllMocks();
});

function comparison(overrides: Partial<HistoryComparison> = {}): HistoryComparison {
  return {
    comparisonId: "scan-new:history",
    scanId: "scan-new",
    previousScanId: "scan-old",
    status: "COMPLETE",
    previousPlatform: "win32",
    previousScannerVersion: "0.1.0",
    previousCollectorProvenance: "windows-native",
    previousCompletedAt: "2026-10-19T10:05:00.000Z",
    domains: [
      {
        domain: "startup-entries",
        status: "COMPLETE",
        comparedItems: 3,
        changeCount: 1,
        detail: "1 startup source compared.",
        limitations: [],
      },
    ],
    changeCount: 1,
    changesTruncated: false,
    limitations: [
      "Historical changes describe differences between two observations; they do not establish cause or intent.",
    ],
    comparedAt: "2026-10-20T10:05:00.000Z",
    createdAt: "2026-10-20T10:05:00.000Z",
    ...overrides,
  };
}

function change(overrides: Partial<HistoryChange> = {}): HistoryChange {
  return {
    changeId: "scan-new:history:abc",
    scanId: "scan-new",
    previousScanId: "scan-old",
    category: "STARTUP_ENTRY_CHANGED",
    domain: "startup-entries",
    evidenceKind: "startup-entry",
    matchStatus: "MATCHED",
    itemKey: "startup|registry-hkcu-run|REGISTRY_RUN|agent",
    itemLabel: "Agent",
    source: "registry-hkcu-run",
    previousEvidenceId: "scan-old:startup:0",
    currentEvidenceId: "scan-new:startup:0",
    previousValue: "enabled=true; C:\\Tools\\agent.exe --startup",
    currentValue: "enabled=true; C:\\Tools\\agent.exe --startup --verbose",
    explanation: "The startup entry changed between scans: command.",
    alternativeExplanations: ["A legitimate application update can rewrite its startup command."],
    limitations: ["A changed command does not establish malicious intent."],
    previousObservedAt: "2026-10-19T10:00:00.000Z",
    currentObservedAt: "2026-10-20T10:00:00.000Z",
    createdAt: "2026-10-20T10:05:00.000Z",
    ...overrides,
  };
}

function overview(overrides: Partial<HistoryOverview> = {}): HistoryOverview {
  return {
    comparison: comparison(),
    changes: [change()],
    count: 1,
    limit: 100,
    offset: 0,
    ...overrides,
  };
}

function makeClient() {
  return {
    getHistory: vi.fn().mockResolvedValue(overview()),
  };
}

function renderPanel(client: ReturnType<typeof makeClient>) {
  return render(
    <HistoryChangesPanel client={client as unknown as ScannerClient} scanId="scan-new" />,
  );
}

describe("HistoryChangesPanel", () => {
  it("does not present a first scan as a clean no-change result", async () => {
    const client = makeClient();
    client.getHistory.mockResolvedValue(
      overview({
        comparison: comparison({
          status: "NO_HISTORY",
          previousScanId: null,
          previousCompletedAt: null,
          domains: [],
          changeCount: 0,
        }),
        changes: [],
        count: 0,
      }),
    );
    renderPanel(client);

    expect(await screen.findByText("No previous completed scan")).toBeTruthy();
    expect(screen.queryByText("No differences observed")).toBeNull();
    expect(screen.queryByText("Load more changes")).toBeNull();
  });

  it("renders change values, context, evidence references and related evidence link", async () => {
    const client = makeClient();
    renderPanel(client);

    expect(await screen.findByText("Startup entry changed")).toBeTruthy();
    expect(screen.getByText("Agent")).toBeTruthy();
    expect(screen.getByText("scan-old")).toBeTruthy();
    expect(screen.getByText("scan-old:startup:0")).toBeTruthy();
    expect(screen.getByText("scan-new:startup:0")).toBeTruthy();
    expect(screen.getByText("enabled=true; C:\\Tools\\agent.exe --startup")).toBeTruthy();

    const link = screen.getByRole("link", { name: /Open related evidence/ });
    expect(link.getAttribute("href")).toBe("#startup-persistence");

    fireEvent.click(screen.getByText("Alternatives & caveats"));
    expect(
      screen.getByText("A legitimate application update can rewrite its startup command."),
    ).toBeTruthy();
    expect(screen.getByText("A changed command does not establish malicious intent.")).toBeTruthy();
  });

  it("distinguishes incomplete comparison with no recorded changes from a clean comparison", async () => {
    const client = makeClient();
    client.getHistory.mockResolvedValue(
      overview({
        comparison: comparison({
          status: "PARTIAL",
          changeCount: 0,
          limitations: ["A startup source was unavailable in one scan."],
        }),
        changes: [],
        count: 0,
      }),
    );
    renderPanel(client);

    expect(await screen.findByText("No comparable changes")).toBeTruthy();
    expect(screen.queryByText("No differences observed")).toBeNull();
  });

  it("labels a complete empty comparison as no differences without overstating scope", async () => {
    const client = makeClient();
    client.getHistory.mockResolvedValue(
      overview({
        comparison: comparison({ changeCount: 0 }),
        changes: [],
        count: 0,
      }),
    );
    renderPanel(client);

    expect(await screen.findByText("No differences observed")).toBeTruthy();
    expect(screen.getByText(/covers only the evidence types shown below/)).toBeTruthy();
  });

  it("loads additional persisted changes without duplicating records", async () => {
    const client = makeClient();
    const second = change({
      changeId: "scan-new:history:def",
      category: "STARTUP_ENTRY_ADDED",
      itemLabel: "NewAgent",
    });
    client.getHistory
      .mockResolvedValueOnce(overview({ changes: [change()], count: 2 }))
      .mockResolvedValueOnce(overview({ changes: [second], count: 2 }));
    renderPanel(client);

    await screen.findByText("Agent");
    fireEvent.click(screen.getByRole("button", { name: /Load more changes/ }));

    expect(await screen.findByText("NewAgent")).toBeTruthy();
    expect(client.getHistory).toHaveBeenLastCalledWith("scan-new", {
      limit: 100,
      offset: 1,
    });
    expect(screen.getAllByTestId("history-change")).toHaveLength(2);
  });

  it("surfaces load failures and recovers on retry", async () => {
    const client = makeClient();
    client.getHistory
      .mockRejectedValueOnce(new ScannerApiError("BACKEND_UNREACHABLE", 0, "down"))
      .mockResolvedValue(overview());
    renderPanel(client);

    expect(await screen.findByText(/Could not load historical comparison/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));

    await waitFor(() => expect(screen.getByText("Startup entry changed")).toBeTruthy());
  });

  it("explains an incompatible previous scan instead of showing a comparison result", async () => {
    const client = makeClient();
    client.getHistory.mockResolvedValue(
      overview({
        comparison: comparison({
          status: "INCOMPATIBLE",
          domains: [],
          changeCount: 0,
          limitations: ["The scans used different collector provenance."],
        }),
        changes: [],
        count: 0,
      }),
    );
    renderPanel(client);

    expect(await screen.findByText("Comparison unavailable")).toBeTruthy();
    expect(screen.getByText(/platform, collector scope or scanner version is incompatible/)).toBeTruthy();
  });
});
