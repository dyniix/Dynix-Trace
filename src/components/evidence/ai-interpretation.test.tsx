import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AiInterpretationPanel from "@/components/evidence/ai-interpretation";
import {
  ScannerApiError,
  type ScanAiAnalysis,
  type ScannerClient,
} from "@/lib/scanner-api";

afterEach(() => {
  vi.clearAllMocks();
});

function analysis(overrides: Partial<ScanAiAnalysis> = {}): ScanAiAnalysis {
  return {
    analysisId: "analysis-1",
    scanId: "scan-1",
    analysisType: "finding-analysis",
    provider: "custom",
    model: "qwen/qwen3.8-27b",
    promptVersion: 1,
    schemaVersion: 1,
    evidenceIds: ["scan-1:file:0"],
    status: "COMPLETED",
    result: {
      advisory: true,
      summary: "The observed digest differs from the reference; the cause is not established.",
      interpretationCertainty: "MODERATE",
      statements: [
        {
          kind: "FACT",
          statement: "The observed digest differs from the reference digest.",
          evidenceIds: ["scan-1:file:0"],
          findingId: null,
        },
        {
          kind: "INTERPRETATION",
          statement: "A legitimate update is one plausible cause.",
          evidenceIds: ["scan-1:file:0"],
          findingId: "scan-1:finding:0",
        },
      ],
      possibleExplanations: ["The emulator updated this component."],
      alternativeLegitimateExplanations: ["A repair replaced the file."],
      uncertainties: ["The update history is unknown."],
      missingInformation: ["A trusted build reference."],
      evidenceIds: ["scan-1:file:0"],
      findingIds: ["scan-1:finding:0"],
      nextSteps: [{ action: "Compare the build with the vendor reference.", resolves: "The update history." }],
      coverageLimitations: ["Only one file was compared."],
      disagreements: [
        { findingId: "scan-1:finding:0", aiStatement: "The reference may not apply to this build." },
      ],
    },
    errorCode: null,
    errorMessage: null,
    createdAt: "2026-10-20T10:00:00.000Z",
    completedAt: "2026-10-20T10:00:04.000Z",
    ...overrides,
  };
}

function makeClient(analyses: ScanAiAnalysis[]) {
  return {
    getAnalyses: vi.fn().mockResolvedValue({
      analyses,
      count: analyses.length,
      limit: 20,
      offset: 0,
    }),
    runAnalysis: vi.fn().mockResolvedValue(analysis()),
  };
}

function renderPanel(client: ReturnType<typeof makeClient>) {
  return render(
    <AiInterpretationPanel client={client as unknown as ScannerClient} scanId="scan-1" />,
  );
}

describe("AiInterpretationPanel", () => {
  it("separates facts, deterministic classification, interpretation and questions", async () => {
    const client = makeClient([analysis()]);
    renderPanel(client);

    expect(await screen.findByText("Verified scanner fact")).toBeTruthy();
    expect(screen.getAllByText("AI interpretation").length).toBeGreaterThan(0);
    expect(screen.getByText(/The observed digest differs from the reference digest/)).toBeTruthy();
    expect(screen.getByText("MODERATE")).toBeTruthy();
  });

  it("shows alternative explanations, uncertainties, coverage limits and next checks", async () => {
    const client = makeClient([analysis()]);
    renderPanel(client);

    expect(await screen.findByText("Possible explanations")).toBeTruthy();
    expect(screen.getByText("The emulator updated this component.")).toBeTruthy();
    expect(screen.getByText("Alternative legitimate explanations")).toBeTruthy();
    expect(screen.getByText("A repair replaced the file.")).toBeTruthy();
    expect(screen.getByText("Uncertainties and missing information")).toBeTruthy();
    expect(screen.getByText("Coverage limitations")).toBeTruthy();
    expect(screen.getByText("Only one file was compared.")).toBeTruthy();
    expect(screen.getByText("Recommended next checks (read-only)")).toBeTruthy();
    expect(screen.getByText("Compare the build with the vendor reference.")).toBeTruthy();
  });

  it("flags a disagreement for review without hiding the deterministic finding", async () => {
    const client = makeClient([analysis()]);
    renderPanel(client);

    expect(
      await screen.findByText(/Flagged for review — AI did not confirm this finding/),
    ).toBeTruthy();
    expect(
      screen.getByText(/The reference may not apply to this build/),
    ).toBeTruthy();
  });

  it("marks the content as advisory and shows the provider metadata", async () => {
    const client = makeClient([analysis()]);
    renderPanel(client);

    expect(await screen.findByText("Advisory only")).toBeTruthy();
    expect(screen.getByText("custom · qwen/qwen3.8-27b")).toBeTruthy();
  });

  it("shows a failed analysis as a failure and never as a result", async () => {
    const client = makeClient([
      analysis({
        status: "FAILED",
        result: null,
        errorCode: "RATE_LIMITED",
        errorMessage: "Provider rate-limited the request (HTTP 429).",
      }),
    ]);
    renderPanel(client);

    expect(await screen.findByTestId("ai-analysis-failed")).toBeTruthy();
    expect(screen.getByText(/RATE_LIMITED/)).toBeTruthy();
    expect(screen.queryByTestId("ai-analysis-result")).toBeNull();
  });

  it("states that no analysis exists instead of showing an example", async () => {
    const client = makeClient([]);
    renderPanel(client);

    expect(
      await screen.findByText(/No AI analysis has been requested for this scan yet/),
    ).toBeTruthy();
  });

  it("requests an analysis and shows the returned result", async () => {
    const client = makeClient([]);
    renderPanel(client);

    fireEvent.click(await screen.findByRole("button", { name: /Run AI analysis/ }));

    await waitFor(() => expect(client.runAnalysis).toHaveBeenCalledWith("scan-1", "finding-analysis"));
    expect(await screen.findByText("Verified scanner fact")).toBeTruthy();
  });

  it("surfaces a provider error when the analysis request fails", async () => {
    const client = makeClient([]);
    client.runAnalysis.mockRejectedValue(
      new ScannerApiError("RATE_LIMITED", 502, "Provider rate-limited the request."),
    );
    renderPanel(client);

    fireEvent.click(await screen.findByRole("button", { name: /Run AI analysis/ }));

    expect(await screen.findByTestId("ai-analysis-error")).toBeTruthy();
    expect(screen.getByText(/Provider rate-limited the request/)).toBeTruthy();
  });
});
