import { describe, expect, it } from "vitest";
import { detectLowEnd } from "@/lib/device-perf";

describe("detectLowEnd", () => {
  it("treats a strong desktop as the full tier", () => {
    expect(
      detectLowEnd({
        search: "",
        reducedMotion: false,
        saveData: false,
        hardwareConcurrency: 8,
        deviceMemory: 8,
      }),
    ).toBe(false);
  });

  it("flags four-or-fewer logical cores", () => {
    expect(detectLowEnd({ search: "", hardwareConcurrency: 4 })).toBe(true);
    expect(detectLowEnd({ search: "", hardwareConcurrency: 2 })).toBe(true);
  });

  it("flags four-or-fewer GB of device memory", () => {
    expect(detectLowEnd({ search: "", hardwareConcurrency: 8, deviceMemory: 4 })).toBe(true);
    expect(detectLowEnd({ search: "", hardwareConcurrency: 8, deviceMemory: 2 })).toBe(true);
  });

  it("flags reduced motion and data-saver preferences", () => {
    expect(detectLowEnd({ search: "", reducedMotion: true, hardwareConcurrency: 16 })).toBe(true);
    expect(detectLowEnd({ search: "", saveData: true, hardwareConcurrency: 16 })).toBe(true);
  });

  it("honours explicit query overrides in both directions", () => {
    expect(
      detectLowEnd({ search: "?perf=low", hardwareConcurrency: 16, deviceMemory: 16 }),
    ).toBe(true);
    expect(
      detectLowEnd({ search: "?perf=full", hardwareConcurrency: 2, deviceMemory: 2 }),
    ).toBe(false);
  });

  it("ignores missing or nonsensical capability values", () => {
    expect(detectLowEnd({ search: "", hardwareConcurrency: null, deviceMemory: null })).toBe(false);
    expect(detectLowEnd({ search: "", hardwareConcurrency: 0, deviceMemory: 0 })).toBe(false);
  });
});
