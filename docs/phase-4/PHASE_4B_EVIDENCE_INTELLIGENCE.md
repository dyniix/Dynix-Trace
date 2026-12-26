# Phase 4B — Evidence Intelligence and Explainable Findings

Date: 2026-07-20
Status: **COMPLETE**

---

## 1. The standardized finding model

`server/src/scanner/analysis/finding-explanation.ts` adds an *explanation
layer* on top of the existing deterministic rows — the stored findings are
never rewritten. Every finding is presented as:

| Field | Meaning |
|---|---|
| `findingId`, `scanId` | stable identity and scan linkage |
| `ruleId`, `ruleVersion` | which rule produced it, at which rule-set version |
| `gameProfile` | the profile of the scan that produced it |
| `category`, `severity` | the deterministic category and severity (unchanged) |
| `classification` | `INFORMATIONAL_OBSERVATION` / `CONFIGURATION_OR_INTEGRITY_ANOMALY` / `SUSPICIOUS_EVIDENCE_REQUIRING_REVIEW` / `STRONGLY_SUPPORTED_RULE_VIOLATION` / `INCONCLUSIVE_OBSERVATION` |
| `confidence` + `confidenceBasis` | `LOW` / `MODERATE` / `HIGH` **about the evidence**, never about cheating |
| `ruleExecutionStatus` | `EVALUATED` (the only value the deterministic engine produces) |
| `explanation` | observed / rule / rationale / evidence / not-concluded / next step |
| `evidenceReferences` | the real evidence ids of that scan |
| `observedAt`, `limitations`, `alternativeExplanations`, `remediation` | timestamps and safe guidance |

## 2. Classifications are conservative

- The masquerade rule is classified `SUSPICIOUS_EVIDENCE_REQUIRING_REVIEW` —
  never a proven violation.
- The unsigned-location, temp-location and verified-mismatch rules are
  `CONFIGURATION_OR_INTEGRITY_ANOMALY`.
- An unknown verification status is `INCONCLUSIVE_OBSERVATION` with `LOW`
  confidence.
- `STRONGLY_SUPPORTED_RULE_VIOLATION` exists in the vocabulary but **no rule
  currently produces it** — a finding may only reach that class through a
  validated, evidence-backed rule, and none exists yet.

## 3. Severity and confidence are separate

Severity describes the potential importance of the observation. Confidence
describes how strongly the *evidence* supports it:

- `unsigned-executable-user-location` → severity `high`, confidence `HIGH`
  (signature status **and** location are observed facts);
- `masquerading-system-binary` → severity `high`, confidence `MODERATE` (the
  publisher was not verified by that rule);
- any rule with an `UNKNOWN` verification status → confidence `LOW`, whatever
  the rule mapping says.

## 4. Deterministic explanations

Each explanation answers the six questions the specification asks for:

1. **What was observed** — the rule's own observation text.
2. **Which rule evaluated it** — the rule id and version.
3. **Why the rule produced this result** — the rationale.
4. **Which evidence supports it** — the evidence ids.
5. **What cannot be concluded** — for example, *"A system binary name running
   from a user-writable path is suspicious, but it does not prove that the
   process is malicious."*
6. **What is a reasonable next step** — a read-only check, never a removal,
   a repair or an automatic action.

## 5. Traceability

- `GET /api/scanner/scans/:scanId/findings` returns the untouched
  deterministic rows **and** the explained view.
- The investigation report now carries the classification, the confidence and
  the full explanation per finding, plus the per-source coverage of the scan.
- Every report text is passed through the existing redaction policy
  (personal profile segments and credential-shaped arguments), verified by the
  existing export test.

## 6. AI behaviour (unchanged, still advisory)

- The AI pipeline is untouched by 4B: it still receives a bounded, redacted
  evidence selection, validates the answer against the strict contract,
  removes invented evidence and finding references and refuses an answer for a
  different game profile.
- The AI can summarise verified evidence and explain possible interpretations.
  It cannot create a finding, change a severity, invent a hash, signature,
  version, rule or coverage, or turn missing evidence into a positive result.
- A provider failure still leaves the deterministic scan, its findings and the
  investigation report fully usable.

## 7. Tests added (8, all passing)

`server/tests/phase-4b-findings.test.ts`: a finding carries a classification,
a confidence and its basis · severity and confidence stay separate · the
explanation states what cannot be concluded · a suspicious observation is never
classified as a proven violation · an unknown verification status is an
inconclusive observation · explanations are deterministic · the findings API
returns the deterministic rows *and* their explanation · the investigation
report carries the classification and the coverage.

## 8. Regression results

| Suite | Result |
|---|---|
| Server (full) | **560 / 560 passed** (543 + 8 new + 9 baseline tests from 4C) |
| Frontend | 113 / 113 |
| Typecheck (server) | clean |

One pre-existing 2D.3 assertion was updated because the *field semantics*
changed deliberately: `classification` now carries the new classification
vocabulary instead of the raw verification status.
