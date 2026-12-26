import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen as testingLibrary } from "@testing-library/react";
import LoadingScreen from "@/components/ui/loading-screen";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Phase 5 loading screen", () => {
  it("shows the full DYNIX name, centred, with a thin progress bar", () => {
    render(<LoadingScreen />);

    const view = testingLibrary.getByTestId("loading-screen");
    expect(view.textContent).toContain("DYNIX");
    // The separate "D" monogram is not shown on the startup screen.
    expect(view.querySelector("svg")).toBeNull();
    const bar = testingLibrary.getByTestId("loading-bar");
    expect(bar).toBeTruthy();
    // The bar is centred under the wordmark.
    expect(bar.className).toContain("self-center");
    // The wordmark compensates the trailing letter-spacing so it is truly centred.
    expect(view.querySelector(".dynix-load-logo")?.className).toContain("pl-[0.42em]");
  });

  it("uses a black background and adds no extra UI elements", () => {
    render(<LoadingScreen />);
    const view = testingLibrary.getByTestId("loading-screen");
    expect(view.className).toContain("bg-black");
    expect(view.className).not.toContain("rounded-");
    expect(view.className).not.toContain("border");
    expect(view.className).not.toContain("shadow");
    expect(testingLibrary.queryByRole("heading")).toBeNull();
    expect(testingLibrary.queryByRole("button")).toBeNull();
  });

  it("does not claim a measurable percentage", () => {
    render(<LoadingScreen />);
    const view = testingLibrary.getByTestId("loading-screen");
    expect(view.textContent).not.toMatch(/%/);
    expect(view.textContent).not.toMatch(/\d/);
  });

  it("covers the whole viewport", () => {
    render(<LoadingScreen />);
    const view = testingLibrary.getByTestId("loading-screen");
    expect(view.className).toContain("fixed");
    expect(view.className).toContain("inset-0");
  });
});
