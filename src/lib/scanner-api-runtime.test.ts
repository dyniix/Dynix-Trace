import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function loadScannerApi() {
  return import("@/lib/scanner-api");
}

describe("desktop runtime API base URL bridge", () => {
  it("prefers the ephemeral loopback backend origin injected by the desktop preload", async () => {
    vi.stubGlobal("dynixTrace", { apiBaseUrl: "http://127.0.0.1:54321/" });
    vi.stubEnv("VITE_SCANNER_API_URL", "http://127.0.0.1:3999");

    const mod = await loadScannerApi();
    expect(mod.SCANNER_API_URL).toBe("http://127.0.0.1:54321");
  });

  it("normalizes localhost and IPv6 loopback origins", async () => {
    vi.stubGlobal("dynixTrace", { apiBaseUrl: "HTTP://LOCALHOST:4100" });
    let mod = await loadScannerApi();
    expect(mod.SCANNER_API_URL).toBe("http://localhost:4100");

    vi.resetModules();
    vi.stubGlobal("dynixTrace", { apiBaseUrl: "http://[::1]:4101" });
    mod = await loadScannerApi();
    expect(mod.SCANNER_API_URL).toBe("http://[::1]:4101");
  });

  it("ignores non-loopback, non-HTTP, and malformed bridge values", async () => {
    for (const bad of [
      "https://evil.example",
      "http://192.168.1.20:3001",
      "http://127.0.0.1:0",
      "http://127.0.0.1:99999",
      "javascript:alert(1)",
      "not a url",
      "",
      42,
    ]) {
      vi.resetModules();
      vi.stubGlobal("dynixTrace", { apiBaseUrl: bad });
      const mod = await loadScannerApi();
      expect(mod.SCANNER_API_URL).toBe(mod.DEFAULT_SCANNER_API_URL);
    }
  });

  it("keeps the documented loopback build-time default when no desktop bridge is present", async () => {
    const mod = await loadScannerApi();
    expect(mod.DEFAULT_SCANNER_API_URL).toBe("http://127.0.0.1:3001");
    expect(mod.SCANNER_API_URL).toBe("http://127.0.0.1:3001");
  });
});
