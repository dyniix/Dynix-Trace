import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Loader from "@/components/ui/loader";

describe("auth loader", () => {
  it("renders the account preparation copy by default", () => {
    render(<Loader data-testid="loader" />);

    expect(screen.getByTestId("loader").textContent).toContain("Configuring your account...");
    expect(screen.getByTestId("loader").textContent).toContain(
      "Please wait while we prepare everything for you",
    );
  });

  it("accepts the auth stage copy", () => {
    render(<Loader title="Signing you in..." subtitle="Restoring your session." />);

    expect(screen.getByText("Signing you in...")).toBeTruthy();
    expect(screen.getByText("Restoring your session.")).toBeTruthy();
  });
});
