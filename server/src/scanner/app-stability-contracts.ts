import { z } from "zod";

const ISO_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const isoUtc = z.string().regex(ISO_UTC_PATTERN, "Expected an ISO-8601 UTC timestamp.");

/**
 * Phase 3F — application stability evidence.
 *
 * Windows records why an application did not start (a crash, a blocked
 * image, a policy block) in the event log, not in the process table. This
 * contract describes those observations. They are *evidence*, never a
 * finding: a crashing application is not a malicious one.
 */

export const APP_STABILITY_EVENT_KINDS = [
  "APPLICATION_CRASH",
  "BLOCKED_BY_POLICY",
  "BLOCKED_BY_SECURITY",
  "HARDWARE_ERROR",
] as const;
export type AppStabilityEventKind = (typeof APP_STABILITY_EVENT_KINDS)[number];

export const APP_STABILITY_SOURCE_EVENT_IDS = [
  "1000", // Application Error - unhandled exception / access violation
  "1001", // Windows Error Reporting
  "1026", // Application cannot be started
  "1027", // Restricted by Group Policy
  "3076", // Code Integrity - image blocked
  "3077", // Code Integrity - policy applied
] as const;

export const appStabilityObservationSchema = z
  .strictObject({
    observationId: z.string().min(1).max(200),
    scanId: z.string().min(1).max(64),
    kind: z.enum(APP_STABILITY_EVENT_KINDS),
    /** The executable the event is about, as Windows reported it. */
    executablePath: z.string().min(1).max(600).nullable(),
    processName: z.string().min(1).max(260).nullable(),
    /** The module the fault happened in, when Windows reported one. */
    faultingModule: z.string().min(1).max(300).nullable(),
    /** The exception code, as an unsigned 32-bit value. */
    exceptionCode: z.number().int().min(0).max(4294967295).nullable(),
    /** How many matching events were observed in the window. */
    occurrences: z.number().int().min(1).max(100000),
    firstSeenAt: isoUtc,
    lastSeenAt: isoUtc,
    /** The Windows event id the observation came from. */
    sourceEventId: z.string().min(1).max(20),
    source: z.enum(["windows-native", "mocked"]),
    limitations: z.array(z.string().min(1).max(300)).max(12),
  })
  .superRefine((observation, ctx) => {
    if (
      observation.executablePath === null &&
      observation.processName === null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["executablePath"],
        message:
          "An observation must identify the application it is about, by path or by process name.",
      });
    }
  });
export type AppStabilityObservation = z.infer<typeof appStabilityObservationSchema>;

export const appStabilityInspectionSchema = z.strictObject({
  scanId: z.string().min(1).max(64),
  status: z.enum(["COMPLETED", "PARTIAL", "UNAVAILABLE", "FAILED"]),
  windowHours: z.number().int().min(1).max(168),
  observations: z.array(appStabilityObservationSchema).max(500),
  sourceEventIds: z.array(z.string().min(1).max(20)).max(20),
  warnings: z.array(z.object({
    code: z.string().min(1).max(80),
    message: z.string().min(1).max(300),
    occurrences: z.number().int().min(1).max(100000),
  })).max(50),
  limitations: z.array(z.string().min(1).max(300)).max(20),
  inspectedAt: isoUtc,
});
export type AppStabilityInspection = z.infer<typeof appStabilityInspectionSchema>;
