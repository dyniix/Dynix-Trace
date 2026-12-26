import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ModuleStatusPanel from "@/components/ui/module-status";
import {
  ScannerApiError,
  type ScanModuleOverview,
  type ScanModuleStatusRecord,
  type ScannerClient,
} from "@/lib/scanner-api";

afterEach(() => {
  vi.clearAllMocks();
});

function module(
  overrides: Partial<ScanModuleStatusRecord> = {},
): ScanModuleStatusRecord {
  return {
    scanId: "scan-1",
    module: "process-inventory",
    status: "COMPLETED",
    startedAt: "2026-10-20T10:00:00.000Z",
    completedAt: "2026-10-20T10:00:02.000Z",
    durationMs: 2000,
    observedCount: 12,
    checkedCount: 12,
    skippedReason: null,
    detail: "12 process record(s) collected.",
    limitations: [],
    warnings: [],
    ...overrides,
  };
}

function overview(
  modules: ScanModuleStatusRecord[],
): ScanModuleOverview {
  const summary = {
    total: modules.length,
    completed: 0,
    partial: 0,
    skipped: 0,
    unavailable: 0,
    failed: 0,
    pending: 0,
    running: 0,
    cancelled: 0,
  };
  for (const record of modules) {
    const key = record.status.toLowerCase() as keyof typeof summary;
    if (key !== "total") summary[key] += 1;
  }
  return { modules, summary };
}

function makeClient(overviewValue: ScanModuleOverview) {
  return { getModules: vi.fn().mockResolvedValue(overviewValue) };
}

function renderPanel(client: ReturnType<typeof makeClient>) {
  return render(
    <ModuleStatusPanel client={client as unknown as ScannerClient} scanId="scan-1" />,
  );
}

describe("ModuleStatusPanel", () => {
  it("shows each module with its real status, counts and duration", async () => {
    const client = makeClient(
      overview([
        module(),
        module({
          module: "security-posture",
          status: "PARTIAL",
          detail: "26 observation(s), 16 exclusion(s) from 3 source(s).",
          observedCount: 26,
          checkedCount: 3,
          durationMs: 1500,
        }),
      ]),
    );
    renderPanel(client);

    expect(await screen.findByText("Process inventory")).toBeTruthy();
    expect(screen.getAllByText("Security posture").length).toBeGreaterThan(0);
    expect(screen.getByText("12 process record(s) collected.")).toBeTruthy();
    expect(screen.getByText("12 observed")).toBeTruthy();
    expect(screen.getByText("2.0 s")).toBeTruthy();
    expect(screen.getByText("Partial")).toBeTruthy();
  });

  it("lists unavailable checks with the reason instead of implying success", async () => {
    const client = makeClient(
      overview([
        module(),
        module({
          module: "emulator-file-integrity",
          status: "SKIPPED",
          skippedReason: "No supported emulator installation was detected.",
          detail: "File inspection was skipped because no supported emulator was detected.",
          observedCount: 0,
          checkedCount: 0,
          durationMs: null,
        }),
        module({
          module: "historical-comparison",
          status: "UNAVAILABLE",
          skippedReason: "No previous completed scan is available, so no historical comparison was performed.",
          detail: "This is the first completed scan, so there is nothing to compare against yet.",
          observedCount: 0,
          checkedCount: 0,
          durationMs: null,
        }),
      ]),
    );
    renderPanel(client);

    expect(await screen.findByText("Unavailable checks")).toBeTruthy();
    expect(
      screen.getAllByText(/No supported emulator installation was detected/).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText(/No previous completed scan is available/).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText("Every module of this scan completed")).toBeNull();
  });

  it("never describes a failed module as a successful check", async () => {
    const client = makeClient(
      overview([
        module({
          module: "security-posture",
          status: "FAILED",
          detail: "The security posture inspection failed unexpectedly.",
          skippedReason:
            "The security posture inspection failed, so no protection-state conclusion is reported for this scan.",
          observedCount: 0,
          checkedCount: 0,
          durationMs: 90,
        }),
      ]),
    );
    renderPanel(client);

    expect(await screen.findByText("Failed")).toBeTruthy();
    expect(screen.getByText(/inspection failed unexpectedly/)).toBeTruthy();
  });

  it("surfaces a load failure and recovers on retry", async () => {
    const client = makeClient(overview([module()]));
    client.getModules
      .mockRejectedValueOnce(new ScannerApiError("BACKEND_UNREACHABLE", 0, "down"))
      .mockResolvedValue(overview([module()]));
    renderPanel(client);

    expect(await screen.findByText(/Could not load module status/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));

    await waitFor(() => expect(screen.getByText("Process inventory")).toBeTruthy());
  });

  it("renders a compact variant for the console without losing the status", async () => {
    const client = makeClient(
      overview([
        module(),
        module({
          module: "baseline-comparison",
          status: "UNAVAILABLE",
          skippedReason: "No verified baseline reference is available.",
          observedCount: 0,
          checkedCount: 0,
          durationMs: null,
        }),
      ]),
    );
    render(
      <ModuleStatusPanel
        client={client as unknown as ScannerClient}
        scanId="scan-1"
        variant="compact"
      />,
    );

    expect(await screen.findByTestId("module-status-compact")).toBeTruthy();
    expect(screen.getByText("Process inventory")).toBeTruthy();
    expect(screen.getByText("Baseline comparison")).toBeTruthy();
    expect(screen.getByText(/Unavailable checks/)).toBeTruthy();
  });
});
