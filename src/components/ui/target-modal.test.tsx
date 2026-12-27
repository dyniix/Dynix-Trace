import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import TargetModal from "@/components/ui/target-modal";

afterEach(() => cleanup());

describe("Target selection support", () => {
  it("marks only BGMI and Free Fire as supported", () => {
    render(<TargetModal initialId={null} onCancel={() => {}} onConfirm={() => {}} />);

    const options = screen.getAllByRole("button").filter((button) =>
      button.classList.contains("dynix-game-option"),
    );
    const byName = new Map(options.map((button) => [button.textContent ?? "", button]));
    const supported = options.filter((button) => button.dataset.supported === "true");
    const unsupported = options.filter((button) => button.dataset.supported === "false");

    expect(supported).toHaveLength(2);
    expect(unsupported).toHaveLength(3);
    expect([...byName.keys()].some((name) => name.includes("BGMI"))).toBe(true);
    expect([...byName.keys()].some((name) => name.includes("Free Fire"))).toBe(true);
    for (const button of unsupported) {
      expect(button.getAttribute("aria-disabled")).toBe("true");
    }
  });

  it("shows a currently unsupported popup instead of selecting a disabled app", () => {
    const onConfirm = vi.fn();
    render(<TargetModal initialId={null} onCancel={() => {}} onConfirm={onConfirm} />);

    const valorant = screen
      .getAllByRole("button")
      .find((button) => (button.textContent ?? "").includes("Valorant"));
    expect(valorant).toBeTruthy();
    fireEvent.click(valorant!);

    const popup = screen.getByRole("alertdialog", { name: "Currently unsupported" });
    expect(popup).toBeTruthy();
    expect(popup.textContent).toContain("Only BGMI and Free Fire scans are available.");
    expect(screen.getByRole("button", { name: "Continue" }).hasAttribute("disabled")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("still allows selecting and confirming BGMI and Free Fire", () => {
    const onConfirm = vi.fn();
    render(<TargetModal initialId={null} onCancel={() => {}} onConfirm={onConfirm} />);

    const bgmi = screen
      .getAllByRole("button")
      .find((button) => (button.textContent ?? "").trim().startsWith("03BGMI"));
    expect(bgmi).toBeTruthy();
    fireEvent.click(bgmi!);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onConfirm).toHaveBeenCalledWith("bgmi");
  });
});
