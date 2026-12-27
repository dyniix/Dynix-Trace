import assert from "node:assert/strict";
import { test } from "node:test";
import { readEnv } from "../src/env.ts";

test("readEnv records DYNIX_TRACE_SELF_EXECUTABLE as an excluded executable path", () => {
  const selfPath = "C:\\Users\\tester\\AppData\\Local\\Programs\\DYNIX TRACE\\DYNIX TRACE.exe";
  const env = readEnv({ DYNIX_TRACE_SELF_EXECUTABLE: selfPath }, "C:\\Users\\tester\\app");
  assert.equal(
    env.excludedExecutablePaths.some((value) => value.endsWith("\\dynix trace\\dynix trace.exe")),
    true,
  );
});

test("readEnv leaves excluded executable paths empty when no self executable is configured", () => {
  const env = readEnv({}, "C:\\Users\\tester\\app");
  const nodeName = process.execPath.replace(/\\/g, "/").split("/").pop()?.toLowerCase();
  if (nodeName === "dynix trace.exe") {
    // Packaged backend: process.execPath is DYNIX TRACE.exe and is excluded automatically.
    assert.equal(env.excludedExecutablePaths.length >= 1, true);
    return;
  }
  assert.deepEqual(env.excludedExecutablePaths, []);
});
