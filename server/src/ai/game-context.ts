import type { ScanGameCategory, ScanGameProfile } from "../scanner/contracts.ts";
import {
  gameProfileDefinition,
  GAME_RULE_SET_VERSION,
  type GameCapability,
} from "../scanner/game-profiles.ts";

/**
 * Phase 3C — the game-aware AI context.
 *
 * The context is assembled from the *persisted* scan state and the versioned
 * profile registry. It contains only facts that exist: the validated profile,
 * the rule set that was applied, the capabilities that were implemented and
 * the ones that were not. Nothing here invents evidence, a reference or a
 * detection.
 */

export type AiGameContext = {
  /** The validated profile of the scan, or null when it is unknown. */
  profile: ScanGameProfile | null;
  displayName: string;
  category: ScanGameCategory | null;
  environment: string;
  ruleSetVersion: string;
  /** The rules that were applied to this scan. */
  applicableRuleIds: string[];
  /** The game-specific rules that exist but are not implemented. */
  notImplementedRuleIds: string[];
  /** What the profile can actually check. */
  implementedCapabilities: { id: string; label: string; detail: string }[];
  /** What the profile explicitly cannot check today. */
  unavailableCapabilities: {
    id: string;
    label: string;
    status: GameCapability["status"];
    reason: string | null;
  }[];
  /** Legitimate software and common false-positive considerations. */
  falsePositiveConsiderations: string[];
  /** Detection categories the product does not attempt for this profile. */
  unsupportedDetectionCategories: string[];
  /** The statement the model must repeat when a capability is missing. */
  notInspectedStatement: string;
};

export const NOT_INSPECTED_STATEMENT =
  "This capability is not implemented or could not be inspected in this scan. It is reported as NOT_INSPECTED, not as a clean result.";

function coverageOf(profile: ScanGameProfile | null): AiGameContext {
  if (profile === null) {
    return {
      profile: null,
      displayName: "Unknown profile",
      category: null,
      environment:
        "The game profile of this scan is unknown. No game-specific coverage can be stated, and the shared Windows checks are not game-specific either.",
      ruleSetVersion: GAME_RULE_SET_VERSION,
      applicableRuleIds: [],
      notImplementedRuleIds: [],
      implementedCapabilities: [],
      unavailableCapabilities: [],
      falsePositiveConsiderations: [
        "An unknown profile means no game-specific conclusion can be drawn from this scan.",
      ],
      unsupportedDetectionCategories: [],
      notInspectedStatement: NOT_INSPECTED_STATEMENT,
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
    implementedCapabilities: definition.capabilities
      .filter((capability) => capability.status === "COMPLETE")
      .map((capability) => ({
        id: capability.id,
        label: capability.label,
        detail: capability.detail,
      })),
    unavailableCapabilities: definition.capabilities
      .filter((capability) => capability.status !== "COMPLETE")
      .map((capability) => ({
        id: capability.id,
        label: capability.label,
        status: capability.status,
        reason: capability.reason,
      })),
    falsePositiveConsiderations: [...definition.knownFalsePositiveRisks],
    unsupportedDetectionCategories: [...definition.unsupportedDetectionCategories],
    notInspectedStatement: NOT_INSPECTED_STATEMENT,
  };
}

export function buildAiGameContext(profile: ScanGameProfile | null): AiGameContext {
  const context = coverageOf(profile);
  // The context travels to an external provider, so it is compacted: the
  // identifiers, the status and a short reason are kept, the long prose is
  // dropped. The full text stays in the local registry.
  return {
    ...context,
    implementedCapabilities: context.implementedCapabilities
      .slice(0, 8)
      .map((capability) => ({
        id: capability.id,
        label: capability.label,
        detail: capability.detail.slice(0, 160),
      })),
    unavailableCapabilities: context.unavailableCapabilities.slice(0, 8).map((capability) => ({
      id: capability.id,
      label: capability.label,
      status: capability.status,
      reason: capability.reason === null ? null : capability.reason.slice(0, 200),
    })),
    notImplementedRuleIds: context.notImplementedRuleIds.slice(0, 10),
    falsePositiveConsiderations: context.falsePositiveConsiderations.slice(0, 6),
    unsupportedDetectionCategories: context.unsupportedDetectionCategories.slice(0, 6),
    environment: context.environment.slice(0, 400),
  };
}
