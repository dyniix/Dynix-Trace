import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import {
  adoptRunningScan,
  resetActiveScanStore,
  startActiveScan,
  useActiveScan,
} from "@/lib/active-scan";
import type { ScannerClient } from "@/lib/scanner-api";

afterEach(() => {
  resetActiveScanStore();
  vi.clearAllMocks();
});

function makeClient() {
  return {
    startScan: vi.fn(async (gameProfile: string) => ({
      scanId: "scan-1",
      status: "RUNNING" as const,
      gameProfile: gameProfile as "free_fire",
    })),
    getScan: vi.fn().mockResolvedValue({
      scanId: "scan-1",
      status: "RUNNING" as const,
      platform: "win32",
      scannerVersion: "0.1.0",
      collectorProvenance: "mocked" as const,
      gameProfile: "free_fire" as const,
      progress: null,
      checksAttempted: 1,
      checksCompleted: 0,
      processCount: 0,
      findingsCount: 0,
      warnings: [],
      limitations: [],
      error: null,
      createdAt: "2026-10-20T10:00:00.000Z",
      startedAt: "2026-10-20T10:00:01.000Z",
      completedAt: null,
    }),
    listScans: vi.fn().mockResolvedValue([]),
  };
}

describe("active scan store — game profile", () => {
  it("sends the selected profile with the start request", async () => {
    const client = makeClient();
    await startActiveScan(client as unknown as ScannerClient, "valorant");
    expect(client.startScan).toHaveBeenCalledWith("valorant");
  });

  it("keeps the profile in the store while the scan runs", async () => {
    const client = makeClient();
    await startActiveScan(client as unknown as ScannerClient, "bgmi");
    const { result } = renderHook(() => useActiveScan());
    expect(result.current.gameProfile).toBe("bgmi");
  });

  it("adopts the persisted profile of a running scan after a reload", async () => {
    const client = makeClient();
    client.listScans.mockResolvedValue([
      {
        scanId: "scan-2",
        status: "RUNNING",
        platform: "win32",
        scannerVersion: "0.1.0",
        collectorProvenance: "mocked",
        gameProfile: "minecraft_java",
        progress: null,
        checksAttempted: 1,
        checksCompleted: 0,
        processCount: 0,
        findingsCount: 0,
        warnings: [],
        limitations: [],
        error: null,
        createdAt: "2026-10-20T10:00:00.000Z",
        startedAt: "2026-10-20T10:00:01.000Z",
        completedAt: null,
      },
    ]);
    const { adoptRunningScan: adopt } = { adoptRunningScan };
    await adopt(client as unknown as ScannerClient);
    const { result } = renderHook(() => useActiveScan());
    expect(result.current.gameProfile).toBe("minecraft_java");
  });

  it("keeps the profile unknown for a historical scan without one", async () => {
    const client = makeClient();
    client.listScans.mockResolvedValue([
      {
        scanId: "scan-legacy",
        status: "RUNNING",
        platform: "win32",
        scannerVersion: "0.1.0",
        collectorProvenance: "mocked",
        gameProfile: null,
        progress: null,
        checksAttempted: 1,
        checksCompleted: 0,
        processCount: 0,
        findingsCount: 0,
        warnings: [],
        limitations: [],
        error: null,
        createdAt: "2026-10-20T10:00:00.000Z",
        startedAt: "2026-10-20T10:00:01.000Z",
        completedAt: null,
      },
    ]);
    await adoptRunningScan(client as unknown as ScannerClient);
    const { result } = renderHook(() => useActiveScan());
    expect(result.current.gameProfile).toBeNull();
  });
});
