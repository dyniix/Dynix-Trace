import type { ScanGameProfile } from "../contracts.ts";
import type { FindingRule } from "../ports.ts";
import {
  applicableRuleIds,
  GAME_RULE_SET_VERSION,
  gameProfileDefinition,
  unavailableGameCapabilities,
  type GameCapability,
} from "../game-profiles.ts";

/**
 * Phase 3B — the versioned, game-scoped rule registry.
 *
 * A rule is applied to a scan only when it is explicitly applicable to the
 * scan's game profile and the evidence it requires was actually collected.
 * A rule that is not implemented for a profile is reported as coverage, never
 * silently replaced by a similar rule from another profile.
 */

export type SelectedRuleSet = {
  profile: ScanGameProfile | null;
  ruleSetVersion: string;
  rules: FindingRule[];
  /** Rules that exist for the profile but whose required evidence is missing. */
  skippedForMissingEvidence: { ruleId: string; requiredEvidenceCategories: string[] }[];
  /** Game-specific capabilities that are not implemented or are blocked. */
  unavailableCapabilities: GameCapability[];
};

export type EvidenceCategories = ReadonlySet<string>;

/**
 * Selects the rules for a scan.
 *
 * `collectedCategories` is the set of evidence categories the scan actually
 * collected. A rule whose required categories are missing is not applied and
 * is reported in `skippedForMissingEvidence` — it is never evaluated against
 * incomplete evidence.
 */
export function selectRuleSet(
  rules: readonly FindingRule[],
  profile: ScanGameProfile | null,
  collectedCategories: EvidenceCategories,
): SelectedRuleSet {
  const applicable = profile === null ? null : new Set(applicableRuleIds(profile));
  const selected: FindingRule[] = [];
  const skipped: { ruleId: string; requiredEvidenceCategories: string[] }[] = [];

  for (const rule of rules) {
    const scope = rule.applicableGameProfiles ?? null;
    if (scope !== null && applicable !== null && !scope.includes(profile as never)) {
      // The rule does not apply to this profile at all.
      continue;
    }
    if (scope !== null && applicable === null) {
      // A profile-scoped rule never runs for a scan without a profile.
      continue;
    }
    const required = rule.requiredEvidenceCategories ?? [];
    const missing = required.filter((category) => !collectedCategories.has(category));
    if (missing.length > 0) {
      skipped.push({ ruleId: rule.id, requiredEvidenceCategories: missing });
      continue;
    }
    selected.push(rule);
  }

  return {
    profile,
    ruleSetVersion: GAME_RULE_SET_VERSION,
    rules: selected,
    skippedForMissingEvidence: skipped,
    unavailableCapabilities:
      profile === null ? [] : unavailableGameCapabilities(profile),
  };
}

/**
 * The coverage of a profile: what was implemented, what was not inspected and
 * what is explicitly out of scope. It is the honest answer to "what does
 * this profile actually check?".
 */
export function gameCoverage(profile: ScanGameProfile | null) {
  if (profile === null) {
    return {
      profile: null,
      displayName: "Unknown",
      category: null,
      environment:
        "The game profile of this scan is unknown. The shared Windows modules still ran, but no game-specific coverage can be stated.",
      ruleSetVersion: GAME_RULE_SET_VERSION,
      applicableRuleIds: [] as string[],
      notImplementedRuleIds: [] as string[],
      capabilities: [] as GameCapability[],
      knownFalsePositiveRisks: [] as string[],
      unsupportedDetectionCategories: [] as string[],
    };
  }
  const definition = gameProfileDefinition(profile);
  return {
    profile: definition.id,
    displayName: definition.displayName,
    category: definition.category,
    environment: definition.environment,
    ruleSetVersion: definition.ruleSetVersion,
    applicableRuleIds: [...definition.applicableRuleIds],
    notImplementedRuleIds: [...definition.notImplementedRuleIds],
    capabilities: definition.capabilities.map((capability) => ({ ...capability })),
    knownFalsePositiveRisks: [...definition.knownFalsePositiveRisks],
    unsupportedDetectionCategories: [...definition.unsupportedDetectionCategories],
  };
}
