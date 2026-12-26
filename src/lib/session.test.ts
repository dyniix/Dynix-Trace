import { afterEach, describe, expect, it, vi } from "vitest";
import { endSession, fetchSession } from "@/lib/session";
import { AuthApiError } from "@/lib/auth-api";

const fetchMock = vi.fn();

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

function stubFetch(): void {
  vi.stubGlobal("fetch", fetchMock);
}

const user = {
  id: "usr_1",
  email: "user@example.com",
  displayName: null,
  avatarUrl: null,
  emailVerified: true,
  hasPassword: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};

describe("server-backed session", () => {
  it("returns the session user and sends cookies", async () => {
    stubFetch();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ user }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    await expect(fetchSession()).resolves.toEqual(user);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/auth/me");
    expect(init.credentials).toBe("include");
  });

  it("treats 401 as no session and never throws", async () => {
    stubFetch();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "No session." } }), {
        status: 401,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(fetchSession()).resolves.toBeNull();
  });

  it("reports an unreachable backend as a service error", async () => {
    stubFetch();
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    await expect(fetchSession()).rejects.toBeInstanceOf(AuthApiError);
  });

  it("posts the logout and swallows an unreachable backend", async () => {
    stubFetch();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await endSession();
    expect(String(fetchMock.mock.calls[0][0])).toContain("/api/auth/logout");

    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    await expect(endSession()).resolves.toBeUndefined();
  });
});
