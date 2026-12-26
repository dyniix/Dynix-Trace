import {
  type BaselineConfidence,
  type BaselineState,
  type EmulatorBaselineCatalog,
  type EmulatorBaselineEntry,
  type EmulatorFileEvidence,
  type EmulatorInstallationEvidence,
  type FileIntegrityAssessment,
  type Finding,
  type FindingIntegrity,
  type IntegrityClassification,
  type IntegrityComparisonStatus,
  type ScanWarning,
} from "../contracts.ts";

export function summarizeIntegrityAssessments(
  assessments: readonly FileIntegrityAssessment[],
): IntegritySummary {
  const summary: IntegritySummary = {
    filesAssessed: assessments.length,
    matches: 0,
    mismatches: 0,
    updateMismatches: 0,
    unverified: 0,
    signatureAnomalies: 0,
    missingExpected: 0,
    conflicts: 0,
    insufficientEvidence: 0,
    collectionWarnings: 0,
  };
  for (const assessment of assessments) {
    if (assessment.classification === "INTEGRITY_MATCH") summary.matches += 1;
    if (assessment.classification === "INTEGRITY_MISMATCH") summary.mismatches += 1;
    if (assessment.classification === "LEGITIMATE_UPDATE_MISMATCH") summary.updateMismatches += 1;
    if (assessment.classification === "UNVERIFIED_FILE") summary.unverified += 1;
    if (assessment.classification === "MISSING_EXPECTED_FILE") summary.missingExpected += 1;
    if (assessment.classification === "BASELINE_CONFLICT") summary.conflicts += 1;
    if (assessment.classification === "INSUFFICIENT_EVIDENCE") summary.insufficientEvidence += 1;
    if (assessment.classification === "COLLECTION_WARNING") summary.collectionWarnings += 1;
    if (assessment.signatureAnomaly) summary.signatureAnomalies += 1;
  }
  return summary;
}

export type IntegrityEvaluationInput = {
  scanId: string;
  files: readonly EmulatorFileEvidence[];
  installations: readonly EmulatorInstallationEvidence[];
  catalog: EmulatorBaselineCatalog;
  baselineState: BaselineState;
  createdAt: string;
};

export type IntegritySummary = {
  filesAssessed: number;
  matches: number;
  mismatches: number;
  updateMismatches: number;
  unverified: number;
  signatureAnomalies: number;
  missingExpected: number;
  conflicts: number;
  insufficientEvidence: number;
  collectionWarnings: number;
};

export type IntegrityEvaluationResult = {
  assessments: FileIntegrityAssessment[];
  findings: Finding[];
  warnings: ScanWarning[];
  limitations: string[];
  summary: IntegritySummary;
};

function warning(code: ScanWarning["code"], message: string): ScanWarning {
  return { code, message: message.slice(0, 300), occurrences: 1 };
}

function shortIdPrefix(scanId: string): string {
  return scanId.slice(0, 48);
}

function compareVersionStrings(a: string, b: string): number {
  const left = a.split(".").map((part) => Number.parseInt(part, 10));
  const right = b.split(".").map((part) => Number.parseInt(part, 10));
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function versionApplies(
  entry: EmulatorBaselineEntry,
  installation: EmulatorInstallationEvidence,
): boolean {
  const version = installation.normalizedVersion;
  if (version === null) return false;
  return (
    version.major === entry.applicableVersion.major &&
    version.minor === entry.applicableVersion.minor
  );
}

const CONFIDENCE_RANK: Record<BaselineConfidence, number> = {
  HIGH: 4,
  MEDIUM: 3,
  LOW: 2,
  UNKNOWN: 1,
};

function weakestConfidence(entries: readonly EmulatorBaselineEntry[]): BaselineConfidence {
  return entries.reduce<BaselineConfidence>(
    (weakest, entry) =>
      CONFIDENCE_RANK[entry.confidence] < CONFIDENCE_RANK[weakest]
        ? entry.confidence
        : weakest,
    "HIGH",
  );
}

function observedFacts(file: EmulatorFileEvidence, installation: EmulatorInstallationEvidence | undefined): string[] {
  const facts: string[] = [
    `Emulator family: ${file.family}`,
    `Observed installation version: ${installation?.observedVersion ?? "unresolved"}`,
    `Relative path: ${file.relativePath}`,
    `Path validation: ${file.pathValidation}`,
    `Exists: ${file.exists === null ? "unknown" : file.exists ? "yes" : "no"}`,
  ];
  if (file.fileSizeBytes !== null) facts.push(`File size: ${file.fileSizeBytes} bytes`);
  if (file.modifiedAt !== null) facts.push(`Last modified (UTC): ${file.modifiedAt}`);
  if (file.hash.state === "COMPUTED" && file.hash.value !== null) {
    facts.push(`SHA-256: ${file.hash.value}`);
  } else {
    facts.push(`SHA-256 collection state: ${file.hash.state}`);
  }
  facts.push(`Authenticode status: ${file.signature.status}`);
  if (file.signature.subject !== null) facts.push(`Certificate subject: ${file.signature.subject}`);
  if (file.signature.issuer !== null) facts.push(`Certificate issuer: ${file.signature.issuer}`);
  if (file.signature.rawStatus !== null) facts.push(`Windows signature status: ${file.signature.rawStatus}`);
  if (file.versionInfo.fileVersion !== null) facts.push(`File version: ${file.versionInfo.fileVersion}`);
  if (file.versionInfo.productName !== null) facts.push(`Product: ${file.versionInfo.productName}`);
  if (file.versionInfo.companyName !== null) facts.push(`Company: ${file.versionInfo.companyName}`);
  return facts.slice(0, 16);
}

function referenceFacts(entries: readonly EmulatorBaselineEntry[]): string[] {
  const facts: string[] = [];
  for (const entry of entries.slice(0, 8)) {
    facts.push(
      `Reference ${entry.baselineEntryId} (${entry.trustState}): ${
        entry.expectedSha256 === null ? "no hash" : `SHA-256 ${entry.expectedSha256}`
      }`,
    );
    facts.push(`Reference source: ${entry.referenceSource} (${entry.referenceProvenance})`);
    if (entry.verifiedAt !== null) facts.push(`Reference verified at: ${entry.verifiedAt}`);
    if (entry.expectedSignatureStatus !== null) {
      facts.push(`Expected signature status: ${entry.expectedSignatureStatus}`);
    }
    if (entry.expectedPublisher !== null) facts.push(`Expected publisher: ${entry.expectedPublisher}`);
  }
  return facts.slice(0, 16);
}

function fileReference(file: EmulatorFileEvidence) {
  return {
    kind: "emulator-file" as const,
    refId: file.evidenceId,
    label: `${file.family} · ${file.relativePath}`,
  };
}

function integrityBlock(input: {
  classification: IntegrityClassification;
  confidence: BaselineConfidence;
  baselineReferenceId: string | null;
  observedFacts: string[];
  referenceFacts: string[];
  recommendedNextStep: string;
  updatePossible: boolean;
}): FindingIntegrity {
  return {
    classification: input.classification,
    confidence: input.confidence,
    baselineReferenceId: input.baselineReferenceId,
    observedFacts: input.observedFacts.slice(0, 12),
    referenceFacts: input.referenceFacts.slice(0, 12),
    recommendedNextStep: input.recommendedNextStep.slice(0, 500),
    updatePossible: input.updatePossible,
  };
}

function updatePossibleFor(entry: readonly EmulatorBaselineEntry[], observedFileVersion: string | null): boolean {
  if (observedFileVersion === null) return false;
  if (!/^\d+(\.\d+){0,3}$/.test(observedFileVersion)) return false;
  return entry.some(
    (candidate) =>
      candidate.fileVersionConstraint?.maximum !== null &&
      candidate.fileVersionConstraint?.maximum !== undefined &&
      compareVersionStrings(observedFileVersion, candidate.fileVersionConstraint.maximum) > 0,
  );
}

/**
 * Pure, deterministic comparison engine. It never calls AI, never reads files
 * and never turns a hash difference into a cheating verdict. All result states
 * distinguish what was established from what remains uncertain.
 */
export function evaluateFileIntegrity(input: IntegrityEvaluationInput): IntegrityEvaluationResult {
  const installationById = new Map(
    input.installations.map((installation) => [installation.evidenceId, installation]),
  );
  const baselinesByPath = new Map<string, EmulatorBaselineEntry[]>();
  for (const entry of input.catalog.entries) {
    const key = `${entry.family}|${entry.relativePath.toLowerCase()}`;
    const bucket = baselinesByPath.get(key) ?? [];
    bucket.push(entry);
    baselinesByPath.set(key, bucket);
  }

  const seenEvidence = new Set<string>();
  const files: EmulatorFileEvidence[] = [];
  let duplicateEvidence = 0;
  for (const file of input.files) {
    if (seenEvidence.has(file.evidenceId)) {
      duplicateEvidence += 1;
      continue;
    }
    seenEvidence.add(file.evidenceId);
    files.push(file);
  }
  files.sort(
    (left, right) =>
      left.family.localeCompare(right.family) ||
      left.installationEvidenceId.localeCompare(right.installationEvidenceId) ||
      left.relativePath.localeCompare(right.relativePath) ||
      left.evidenceId.localeCompare(right.evidenceId),
  );

  const assessments: FileIntegrityAssessment[] = [];
  const findings: Finding[] = [];
  const warnings: ScanWarning[] = [];
  const limitations: string[] = [];
  const summary: IntegritySummary = {
    filesAssessed: 0,
    matches: 0,
    mismatches: 0,
    updateMismatches: 0,
    unverified: 0,
    signatureAnomalies: 0,
    missingExpected: 0,
    conflicts: 0,
    insufficientEvidence: 0,
    collectionWarnings: 0,
  };

  const makeFinding = (
    ruleId: string,
    title: string,
    description: string,
    severity: Finding["severity"],
    verificationStatus: Finding["verificationStatus"],
    references: Finding["evidenceReferences"],
    alt: string[],
    findingLimitations: string[],
    integrity: FindingIntegrity,
  ): Finding => ({
    findingId: `${shortIdPrefix(input.scanId)}:if:${findings.length}`,
    scanId: input.scanId,
    ruleId,
    category: "file_integrity",
    title,
    description,
    severity,
    verificationStatus,
    evidenceReferences: references,
    limitations: findingLimitations.slice(0, 12),
    alternativeExplanations: alt.slice(0, 8),
    integrity,
    createdAt: input.createdAt,
  });

  for (const [index, file] of files.entries()) {
    const installation = installationById.get(file.installationEvidenceId);
    const samePath = baselinesByPath.get(`${file.family}|${file.relativePath.toLowerCase()}`) ?? [];
    const applicable = samePath.filter(
      (entry) => installation !== undefined && versionApplies(entry, installation),
    );
    const verified = applicable.filter(
      (entry) => entry.trustState === "VERIFIED_REFERENCE" && entry.expectedSha256 !== null,
    );
    const untrusted = applicable.filter(
      (entry) =>
        entry.trustState === "USER_IMPORTED_UNVERIFIED" ||
        entry.trustState === "LOCALLY_OBSERVED_UNVERIFIED",
    );
    const invalid = applicable.filter((entry) => entry.trustState === "INVALID_INCOMPLETE");
    const incompatible = samePath.filter(
      (entry) => installation !== undefined && !versionApplies(entry, installation),
    );

    const fileLimitations = [...file.limitations];
    if (installation === undefined) {
      fileLimitations.push("No matching emulator installation evidence was found for this file.");
    }
    if (installation !== undefined && installation.normalizedVersion === null) {
      fileLimitations.push(
        "The installation version is unresolved, so version-specific baselines were not applied.",
      );
    }
    if (incompatible.length > 0) {
      fileLimitations.push(
        `${incompatible.length} baseline reference(s) target a different emulator version and were not applied.`,
      );
    }
    if (invalid.length > 0) {
      fileLimitations.push(
        `${invalid.length} baseline reference(s) are incomplete or invalid and were ignored.`,
      );
    }
    if (untrusted.length > 0) {
      fileLimitations.push(
        `${untrusted.length} applicable baseline reference(s) are unverified; comparisons against them are informational only.`,
      );
    }

    const facts = observedFacts(file, installation);
    const refs = verified.length > 0 ? referenceFacts(verified) : referenceFacts(untrusted);
    const observedPathId = fileReference(file);
    const primaryBaselineId = (verified[0] ?? untrusted[0])?.baselineEntryId ?? null;

    let classification: IntegrityClassification;
    let comparisonStatus: IntegrityComparisonStatus;
    let confidence: BaselineConfidence = "UNKNOWN";
    let baselineReferenceIds: string[] = [];
    let updatePossible = false;
    let recommendedNextStep =
      "Collect a complete hash and signature result, then compare with an independently verified reference.";
    let alternatives: string[] = [];

    const pathTrusted = file.pathValidation === "WITHIN_ROOT";

    if (installation === undefined) {
      classification = "INSUFFICIENT_EVIDENCE";
      comparisonStatus = "NO_REFERENCE";
      fileLimitations.push("The file cannot be attributed to a discovered installation.");
    } else if (!pathTrusted) {
      classification = "INSUFFICIENT_EVIDENCE";
      comparisonStatus = "INCOMPLETE";
      fileLimitations.push(
        "The file path was rejected by the safety checks, so no integrity comparison was attempted.",
      );
      recommendedNextStep =
        "Review the installation path and path-safety limitation before attempting another scan.";
    } else if (file.exists === false) {
      if (file.signature.status === "FILE_MISSING" && verified.length > 0) {
        classification = "MISSING_EXPECTED_FILE";
        comparisonStatus = "MISSING";
        confidence = weakestConfidence(verified);
        baselineReferenceIds = verified.map((entry) => entry.baselineEntryId);
        recommendedNextStep =
          "Confirm whether the installed build is complete and verify the installation with the vendor's supported repair or update process.";
        alternatives = [
          "The installation may be incomplete or partially removed.",
          "A legitimate update may have moved or renamed the component.",
        ];
      } else {
        classification = "COLLECTION_WARNING";
        comparisonStatus = "MISSING";
        confidence = "HIGH";
        recommendedNextStep =
          "Confirm the installation root still exists and re-scan; absence is not compared with a trusted reference.";
        fileLimitations.push(
          "The selected file is absent, but no applicable verified baseline establishes that this exact path is expected.",
        );
      }
    } else if (file.exists !== true || !file.isRegularFile) {
      classification = "COLLECTION_WARNING";
      comparisonStatus = "INCOMPLETE";
      confidence = "UNKNOWN";
      recommendedNextStep = "Review the file state and path before attempting another comparison.";
      fileLimitations.push("The selected path is not a readable regular file.");
    } else if (file.hash.state !== "COMPUTED" || file.hash.value === null) {
      classification = verified.length > 0 ? "INSUFFICIENT_EVIDENCE" : "COLLECTION_WARNING";
      comparisonStatus = "INCOMPLETE";
      confidence = "UNKNOWN";
      baselineReferenceIds = verified.map((entry) => entry.baselineEntryId);
      recommendedNextStep =
        "Collect a complete SHA-256 hash with a stable file before comparing against a trusted reference.";
      fileLimitations.push(
        `No complete SHA-256 hash is available (state: ${file.hash.state}).`,
      );
    } else if (verified.length > 0) {
      const expectedHashes = [...new Set(verified.map((entry) => entry.expectedSha256 as string))];
      if (expectedHashes.length > 1) {
        classification = "BASELINE_CONFLICT";
        comparisonStatus = "CONFLICT";
        confidence = "LOW";
        baselineReferenceIds = verified.map((entry) => entry.baselineEntryId);
        recommendedNextStep =
          "Resolve which verified reference applies to this build before drawing any conclusion.";
        alternatives = [
          "Multiple verified references may describe different builds or update channels.",
          "One reference may be outdated even though it was once verified.",
        ];
        fileLimitations.push(
          "Multiple verified baseline entries disagree about the expected hash for this file.",
        );
      } else {
        const expected = expectedHashes[0] as string;
        const matching = verified.filter((entry) => entry.expectedSha256 === expected);
        baselineReferenceIds = matching.map((entry) => entry.baselineEntryId);
        if (file.hash.value === expected) {
          classification = "INTEGRITY_MATCH";
          comparisonStatus = "MATCHED_VERIFIED";
          confidence = weakestConfidence(matching);
          recommendedNextStep =
            "No further integrity action is required for this file; a valid signature or hash match is not proof of trustworthiness.";
          alternatives = [];
        } else {
          updatePossible = updatePossibleFor(matching, file.versionInfo.fileVersion);
          classification = updatePossible ? "LEGITIMATE_UPDATE_MISMATCH" : "INTEGRITY_MISMATCH";
          comparisonStatus = "MISMATCHED_VERIFIED";
          confidence = weakestConfidence(matching);
          recommendedNextStep =
            "Verify the installed build and update history against the vendor's published reference before forming any conclusion.";
          alternatives = [
            "A legitimate software update may have replaced this component.",
            "The file may belong to a different build, channel or localization.",
            "The reference may be outdated or incorrectly applied.",
            "The file may have been modified without authorization.",
          ];
          if (!updatePossible) {
            fileLimitations.push(
              "No observed version evidence establishes whether this difference is a legitimate update.",
            );
          }
        }
      }
    } else if (untrusted.length > 0) {
      const expectedHashes = [
        ...new Set(
          untrusted
            .map((entry) => entry.expectedSha256)
            .filter((value): value is string => value !== null),
        ),
      ];
      baselineReferenceIds = untrusted.map((entry) => entry.baselineEntryId);
      classification = "UNVERIFIED_FILE";
      confidence = "LOW";
      if (expectedHashes.length > 1) {
        comparisonStatus = "CONFLICT";
      } else if (expectedHashes.length === 1) {
        comparisonStatus =
          file.hash.value === expectedHashes[0] ? "MATCHED_UNVERIFIED" : "MISMATCHED_UNVERIFIED";
      } else {
        comparisonStatus = "NO_REFERENCE";
      }
      recommendedNextStep =
        "Obtain an independently verified reference before treating this comparison as evidence of tampering.";
      alternatives = [
        "An imported reference is not independently trusted and may be incomplete, outdated or wrong.",
        "A legitimate software update may have changed the file.",
      ];
      fileLimitations.push(
        "Only unverified baseline references apply; a match or mismatch cannot support a definitive verdict.",
      );
    } else {
      classification = "UNVERIFIED_FILE";
      comparisonStatus = "NO_REFERENCE";
      confidence = "UNKNOWN";
      recommendedNextStep =
        "Collect an independently verified file hash for this exact emulator family and version.";
      alternatives = [
        "No applicable baseline exists, so neither a clean nor a tampered state can be established.",
      ];
    }

    const signatureAnomaly =
      file.signature.status === "INVALID" ||
      (verified.some((entry) => entry.expectedSignatureStatus === "VALID") &&
        file.signature.status === "UNSIGNED");

    const assessment: FileIntegrityAssessment = {
      assessmentId: `${shortIdPrefix(input.scanId)}:ia:${index}`,
      scanId: input.scanId,
      fileEvidenceId: file.evidenceId,
      installationEvidenceId: file.installationEvidenceId,
      family: file.family,
      relativePath: file.relativePath,
      classification,
      comparisonStatus,
      confidence,
      baselineReferenceIds: [...new Set(baselineReferenceIds)].slice(0, 20),
      observedFacts: facts,
      referenceFacts: refs,
      limitations: [...new Set(fileLimitations)].slice(0, 12),
      alternativeExplanations: alternatives.slice(0, 8),
      recommendedNextStep,
      updatePossible,
      signatureAnomaly,
      createdAt: input.createdAt,
    };
    assessments.push(assessment);
    summary.filesAssessed += 1;
    if (classification === "INTEGRITY_MATCH") summary.matches += 1;
    if (classification === "INTEGRITY_MISMATCH") summary.mismatches += 1;
    if (classification === "LEGITIMATE_UPDATE_MISMATCH") summary.updateMismatches += 1;
    if (classification === "UNVERIFIED_FILE") summary.unverified += 1;
    if (classification === "MISSING_EXPECTED_FILE") summary.missingExpected += 1;
    if (classification === "BASELINE_CONFLICT") {
      summary.conflicts += 1;
      warnings.push(
        warning(
          "BASELINE_CONFLICT_DETECTED",
          `${file.relativePath} has conflicting applicable verified baseline references.`,
        ),
      );
    }
    if (classification === "INSUFFICIENT_EVIDENCE") summary.insufficientEvidence += 1;
    if (classification === "COLLECTION_WARNING") summary.collectionWarnings += 1;
    if (signatureAnomaly) summary.signatureAnomalies += 1;

    const findingLimitations = [...assessment.limitations];
    const findingAlternatives = [...assessment.alternativeExplanations];

    if (classification === "INTEGRITY_MISMATCH") {
      findings.push(
        makeFinding(
          "integrity-verified-mismatch",
          `File differs from a trusted reference: ${file.relativePath}`,
          `The complete SHA-256 hash of ${file.relativePath} differs from an applicable verified baseline reference (${baselineReferenceIds.join(", ")}). This records an integrity difference requiring investigation; it is not proof of cheating.`,
          "medium",
          "VERIFIED",
          [observedPathId],
          [
            ...findingAlternatives,
            "A vendor update or hotfix may legitimately change this file.",
            "A different regional or channel build may use a different binary.",
          ],
          [...findingLimitations, "A hash difference alone does not establish intent or cheating."],
          integrityBlock({
            classification,
            confidence,
            baselineReferenceId: primaryBaselineId,
            observedFacts: facts,
            referenceFacts: refs,
            recommendedNextStep,
            updatePossible,
          }),
        ),
      );
    } else if (classification === "LEGITIMATE_UPDATE_MISMATCH") {
      findings.push(
        makeFinding(
          "integrity-version-mismatch",
          `File version is newer than its trusted reference: ${file.relativePath}`,
          `The SHA-256 hash differs from the verified baseline, and the observed file version is newer than the reference's declared range. This may be a legitimate update, but it requires verification rather than a tampering conclusion.`,
          "low",
          "OBSERVED",
          [observedPathId],
          [
            ...findingAlternatives,
            "The installed emulator may have received a newer patch than the reference.",
          ],
          [...findingLimitations, "Version evidence is circumstantial and does not prove legitimacy."],
          integrityBlock({
            classification,
            confidence,
            baselineReferenceId: primaryBaselineId,
            observedFacts: facts,
            referenceFacts: refs,
            recommendedNextStep,
            updatePossible,
          }),
        ),
      );
    } else if (classification === "BASELINE_CONFLICT") {
      findings.push(
        makeFinding(
          "integrity-baseline-conflict",
          `Conflicting trusted references: ${file.relativePath}`,
          "Multiple applicable verified baseline entries disagree about the expected SHA-256 hash. The comparison is ambiguous and no tampering verdict is possible from this evidence.",
          "medium",
          "OBSERVED",
          [observedPathId],
          findingAlternatives,
          findingLimitations,
          integrityBlock({
            classification,
            confidence,
            baselineReferenceId: primaryBaselineId,
            observedFacts: facts,
            referenceFacts: refs,
            recommendedNextStep,
            updatePossible,
          }),
        ),
      );
    } else if (classification === "MISSING_EXPECTED_FILE") {
      findings.push(
        makeFinding(
          "integrity-missing-expected-file",
          `Expected emulator file is missing: ${file.relativePath}`,
          "A file expected by an applicable verified baseline reference is absent from a confirmed installation root. This is a missing-file observation, not automatic evidence of tampering.",
          "medium",
          "OBSERVED",
          [observedPathId],
          [
            "The installation may be incomplete, partially removed or in the middle of an update.",
            "The file may have been renamed or moved by a legitimate build.",
          ],
          findingLimitations,
          integrityBlock({
            classification,
            confidence,
            baselineReferenceId: primaryBaselineId,
            observedFacts: facts,
            referenceFacts: refs,
            recommendedNextStep,
            updatePossible,
          }),
        ),
      );
    } else if (classification === "INSUFFICIENT_EVIDENCE" && verified.length > 0) {
      findings.push(
        makeFinding(
          "integrity-comparison-inconclusive",
          `Integrity comparison is inconclusive: ${file.relativePath}`,
          "An applicable verified reference exists, but the file hash or path evidence is incomplete. No match or mismatch can be established.",
          "low",
          "UNKNOWN",
          [observedPathId],
          ["The file may have been locked, changed or inaccessible during collection."],
          findingLimitations,
          integrityBlock({
            classification,
            confidence,
            baselineReferenceId: primaryBaselineId,
            observedFacts: facts,
            referenceFacts: refs,
            recommendedNextStep,
            updatePossible,
          }),
        ),
      );
    }

    if (signatureAnomaly) {
      const expectedValid = verified.some((entry) => entry.expectedSignatureStatus === "VALID");
      const description =
        file.signature.status === "INVALID"
          ? "Windows reports a cryptographically invalid Authenticode signature. This is verification evidence and a limitation, not proof that the file was used to cheat."
          : "An applicable verified baseline expects a valid signature, but Windows reports the file as unsigned. The signature fact is independent from the hash comparison.";
      findings.push(
        makeFinding(
          "integrity-signature-anomaly",
          `Signature anomaly: ${file.relativePath}`,
          description,
          "medium",
          "VERIFIED",
          [observedPathId],
          [
            "Certificate expiration, revocation-check unavailability or trust-store configuration can affect verification.",
            "A legitimate build or installer variant may be unsigned.",
            "The file may have been replaced or altered.",
          ],
          [
            ...findingLimitations,
            ...(expectedValid ? ["The expectation of a valid signature comes from a baseline reference."] : []),
          ],
          integrityBlock({
            classification: "SIGNATURE_ANOMALY",
            confidence: file.signature.status === "INVALID" ? "HIGH" : confidence,
            baselineReferenceId: primaryBaselineId,
            observedFacts: facts,
            referenceFacts: refs,
            recommendedNextStep:
              "Verify the file's origin and the installed build; do not treat the signature result alone as proof of cheating.",
            updatePossible,
          }),
        ),
      );
    }
  }

  if (duplicateEvidence > 0) {
    limitations.push(
      `${duplicateEvidence} duplicate file evidence record${duplicateEvidence === 1 ? " was" : "s were"} ignored by the comparison engine.`,
    );
  }
  for (const limitation of input.baselineState.limitations) {
    limitations.push(limitation);
  }

  if (files.length > 0 && input.baselineState.verifiedEntries === 0) {
    findings.push(
      makeFinding(
        "integrity-baseline-unavailable",
        "No verified baseline is available",
        `No independently verified reference covers this scan's emulator family and version. File hashes and signatures were collected for ${files.length} file${files.length === 1 ? "" : "s"}, but no trusted match or mismatch can be established. Zero verified mismatches must not be read as proof that the system is clean.`,
        "info",
        "OBSERVED",
        [
          {
            kind: "scan",
            refId: input.scanId,
            label: "Scan integrity context",
          },
        ],
        [
          "An unverified or missing baseline does not mean the files are modified.",
          "An independently verified vendor reference is required for a definitive comparison.",
        ],
        [
          ...input.baselineState.limitations,
          "This finding records a verification limitation, not a cheating verdict.",
        ],
        integrityBlock({
          classification: "INSUFFICIENT_EVIDENCE",
          confidence: "UNKNOWN",
          baselineReferenceId: null,
          observedFacts: [
            `Files assessed: ${summary.filesAssessed}`,
            `Verified baseline entries: ${input.baselineState.verifiedEntries}`,
            `Unverified entries: ${input.baselineState.unverifiedEntries}`,
            `Rejected entries: ${input.baselineState.invalidEntries}`,
          ],
          referenceFacts: [],
          recommendedNextStep:
            "Provision an independently verified baseline for the observed emulator version, then rescan.",
          updatePossible: false,
        }),
      ),
    );
  } else if (summary.unverified > 0) {
    findings.push(
      makeFinding(
        "integrity-unverified-files",
        "Some files have no applicable verified baseline",
        `${summary.unverified} of ${summary.filesAssessed} assessed file${summary.filesAssessed === 1 ? "" : "s"} have no applicable verified reference. Their hash and signature facts are recorded, but no trusted comparison is possible for them.`,
        "info",
        "OBSERVED",
        files.slice(0, 50).map(fileReference),
        ["A missing reference is not evidence of tampering."],
        ["Only files covered by an applicable verified reference can receive a trusted comparison."],
        integrityBlock({
          classification: "UNVERIFIED_FILE",
          confidence: "UNKNOWN",
          baselineReferenceId: null,
          observedFacts: [`Unverified files: ${summary.unverified}`],
          referenceFacts: [],
          recommendedNextStep:
            "Obtain verified references for the remaining files or confirm that the file set is complete.",
          updatePossible: false,
        }),
      ),
    );
  }

  return { assessments, findings, warnings, limitations: [...new Set(limitations)], summary };
}
