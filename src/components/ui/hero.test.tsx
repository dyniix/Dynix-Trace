import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Hero from "@/components/ui/hero";

// The home page renders a WebGL shader and talks to the scanner. Both are
// irrelevant for the sign-out control, so they are stubbed here.
vi.mock("@paper-design/shaders-react", () => ({
  PulsingBorder: () => null,
}));

vi.mock("@/lib/active-scan", () => ({
  adoptRunningScan: vi.fn().mockResolvedValue(undefined),
  startActiveScan: vi.fn().mockResolvedValue(undefined),
  useActiveScan: () => ({
    starting: false,
    scanId: null,
    status: null,
    gameProfile: null,
    inProgress: false,
  }),
}));

describe("AI config panel visibility", () => {
  const originalBridge = window.dynixTrace;

  afterEach(() => {
    window.dynixTrace = originalBridge;
  });

  it("hides the AI configuration trigger in the installed desktop runtime", () => {
    window.dynixTrace = {
      apiBaseUrl: "http://127.0.0.1:41234",
      desktop: true,
      platform: "win32",
    };
    render(<Hero onSignOut={() => {}} />);

    expect(screen.queryByRole("button", { name: "AI ACTIVE" })).toBeNull();
    expect(screen.getByText("AI ACTIVE")).toBeTruthy();
  });
});

describe("Phase 5 sign-out control", () => {
  it("offers a sign-out button in the navigation", () => {
    render(<Hero onSignOut={() => {}} />);

    const button = screen.getByRole("button", { name: "Sign out" });
    expect(button).toBeTruthy();
    expect(button.textContent).toContain("Sign out");
  });

  it("hands the sign-out back to the application", () => {
    const onSignOut = vi.fn();
    render(<Hero onSignOut={onSignOut} />);

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it("keeps the control reachable by keyboard", () => {
    render(<Hero onSignOut={() => {}} />);

    const button = screen.getByRole("button", { name: "Sign out" });
    button.focus();
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute("type")).toBe("button");
  });
});
