import type { DatabaseSync } from "node:sqlite";
import {
  parseBaselineStateContract,
  parseEmulatorDiscoveryContract,
  parseEmulatorFileEvidenceContract,
  parseEmulatorInstallationContract,
  parseFileIntegrityAssessmentContract,
  parseFindingContract,
  parseHistoryChangeContract,
  parseHistoryComparisonContract,
  parseProcessEvidenceContract,
  parseScanAiAnalysisContract,
  parseScanEvidenceCoverageContract,
  parseScanModuleStatusContract,
  parseSecurityObservationContract,
  parseSecurityPostureContract,
  parseStartupEntryContract,
  parseStartupInspectionContract,
  scanJobSchema,
  SCAN_PROGRESS_STAGES,
  type BaselineState,
  type EmulatorDiscoveryResult,
  type EmulatorFileEvidence,
  type EmulatorInstallationEvidence,
  type FileIntegrityAssessment,
  type Finding,
  type HistoryChange,
  type HistoryComparison,
  type ProcessEvidence,
  type ScanAiAnalysis,
  type ScanEvidenceCoverage,
  type ScanGameProfile,
  type ScanJob,
  type ScanModuleStatusRecord,
  type SecurityObservation,
  type SecurityPosture,
  type StartupEntry,
  type StartupInspection,
} from "./contracts.ts";
import {
  parseBaselineComparisonContract as parseBaselineComparison,
  parseBaselineContract as parseBaseline,
  parseBaselineEntryContract as parseBaselineEntry,
  type Baseline,
  type BaselineEntry,
} from "./analysis/baseline.ts";
import { scanEventInputSchema, scanEventSchema, type ScanEvent, type ScanEventInput } from "./events.ts";
import {
  parseInvestigationReport,
} from "./analysis/investigation-report.ts";
import {
  normalizeStoredBaselineComparison,
  normalizeStoredBaselineEntry,
  normalizeStoredCoverageRecord,
  normalizeStoredEmulatorDiscovery,
  normalizeStoredEmulatorFileEvidence,
  normalizeStoredEmulatorInstallation,
  normalizeStoredHistoryChange,
  normalizeStoredIntegrityAssessment,
  normalizeStoredInvestigationReport,
} from "./legacy-emulator.ts";
import type { ScanPersistencePort } from "./ports.ts";

/**
 * Additive schema for the Phase 2A scanner. These tables are namespaced
 * separately from the legacy `scan_jobs` / `findings` tables so the existing
 * emulator-era constraints are never rebuilt or dropped. All statements are
 * CREATE ... IF NOT EXISTS: opening an existing database only adds what is
 * missing.
 */
export const SCANNER_SCHEMA = `
CREATE TABLE IF NOT EXISTS scanner_jobs (
  scan_id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'RUNNING', 'COMPLETED', 'COMPLETED_WITH_WARNINGS', 'FAILED', 'CANCELLED')),
  platform TEXT NOT NULL,
  scanner_version TEXT NOT NULL,
  collector_provenance TEXT NOT NULL CHECK (collector_provenance IN ('windows-native', 'mocked')),
  game_profile TEXT,
  progress_stage TEXT,
  checks_attempted INTEGER NOT NULL DEFAULT 0 CHECK (checks_attempted >= 0),
  checks_completed INTEGER NOT NULL DEFAULT 0 CHECK (checks_completed >= 0),
  process_count INTEGER NOT NULL DEFAULT 0 CHECK (process_count >= 0),
  findings_count INTEGER NOT NULL DEFAULT 0 CHECK (findings_count >= 0),
  warnings_json TEXT NOT NULL DEFAULT '[]',
  limitations_json TEXT NOT NULL DEFAULT '[]',
  error_code TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS scan_process_evidence (
  evidence_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  process_id INTEGER NOT NULL CHECK (process_id >= 0),
  is_executable_evidence INTEGER NOT NULL DEFAULT 0 CHECK (is_executable_evidence IN (0, 1)),
  payload_json TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('windows-native', 'mocked'))
);

CREATE TABLE IF NOT EXISTS scanner_findings (
  finding_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  rule_id TEXT NOT NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  game_profile TEXT,
  rule_set_version TEXT,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_events (
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq >= 1),
  kind TEXT NOT NULL CHECK (kind IN ('command', 'info', 'success', 'warn', 'risk', 'error')),
  text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (scan_id, seq)
);

CREATE TABLE IF NOT EXISTS scanner_emulator_discovery (
  scan_id TEXT PRIMARY KEY REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('COMPLETED', 'PARTIAL', 'FAILED')),
  payload_json TEXT NOT NULL,
  discovered_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_emulator_evidence (
  evidence_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  family TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('windows-native', 'mocked'))
);

CREATE TABLE IF NOT EXISTS scan_emulator_file_evidence (
  evidence_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  installation_evidence_id TEXT NOT NULL,
  family TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  hash_state TEXT NOT NULL,
  signature_status TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('windows-native', 'mocked')),
  collected_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_baseline_states (
  scan_id TEXT PRIMARY KEY REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('VERIFIED_AVAILABLE', 'NO_VERIFIED_BASELINE_AVAILABLE', 'UNAVAILABLE')),
  catalog_id TEXT NOT NULL,
  provenance TEXT NOT NULL CHECK (provenance IN ('builtin-empty', 'local-import')),
  payload_json TEXT NOT NULL,
  loaded_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_file_integrity_assessments (
  assessment_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  file_evidence_id TEXT NOT NULL,
  installation_evidence_id TEXT NOT NULL,
  classification TEXT NOT NULL,
  confidence TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_security_posture (
  scan_id TEXT PRIMARY KEY REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('COMPLETED', 'PARTIAL', 'UNAVAILABLE', 'FAILED', 'CANCELLED')),
  payload_json TEXT NOT NULL,
  inspected_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_security_observations (
  observation_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  source TEXT NOT NULL,
  value_status TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  collected_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_startup_inspections (
  scan_id TEXT PRIMARY KEY REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('COMPLETED', 'PARTIAL', 'UNAVAILABLE', 'FAILED', 'CANCELLED')),
  payload_json TEXT NOT NULL,
  inspected_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_startup_entries (
  entry_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  category TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  collection_status TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  collected_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_history_comparisons (
  scan_id TEXT PRIMARY KEY REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  previous_scan_id TEXT REFERENCES scanner_jobs(scan_id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN ('NO_HISTORY', 'COMPLETE', 'PARTIAL', 'INCOMPLETE', 'INCOMPATIBLE')),
  change_count INTEGER NOT NULL DEFAULT 0 CHECK (change_count >= 0),
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_history_changes (
  change_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  previous_scan_id TEXT REFERENCES scanner_jobs(scan_id) ON DELETE SET NULL,
  domain TEXT NOT NULL,
  category TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_module_status (
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  module TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'RUNNING', 'COMPLETED', 'PARTIAL', 'SKIPPED', 'UNAVAILABLE', 'FAILED', 'CANCELLED')),
  started_at TEXT,
  completed_at TEXT,
  duration_ms INTEGER,
  observed_count INTEGER NOT NULL DEFAULT 0,
  checked_count INTEGER NOT NULL DEFAULT 0,
  skipped_reason TEXT,
  detail TEXT,
  limitations_json TEXT NOT NULL DEFAULT '[]',
  warnings_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (scan_id, module)
);

CREATE TABLE IF NOT EXISTS scan_ai_analyses (
  analysis_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  analysis_type TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_version INTEGER NOT NULL,
  schema_version INTEGER NOT NULL,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL CHECK (status IN ('COMPLETED', 'FAILED')),
  result_json TEXT,
  error_code TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS scan_investigation_reports (
  report_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  schema_version INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('COMPLETE', 'PARTIAL', 'INCOMPLETE', 'UNAVAILABLE')),
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_evidence_coverage (
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  source_id TEXT NOT NULL,
  label TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('COMPLETE', 'PARTIAL', 'NOT_IMPLEMENTED', 'UNSUPPORTED', 'UNAVAILABLE', 'PERMISSION_DENIED', 'FAILED', 'SKIPPED')),
  required INTEGER NOT NULL DEFAULT 0,
  started_at TEXT,
  completed_at TEXT,
  duration_ms INTEGER,
  evidence_count INTEGER NOT NULL DEFAULT 0,
  failure_reason TEXT,
  limitations_json TEXT NOT NULL DEFAULT '[]',
  details_json TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (scan_id, source_id)
);

CREATE TABLE IF NOT EXISTS scan_baselines (
  baseline_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  game_profile TEXT,
  profile_schema_version TEXT NOT NULL,
  rule_set_version TEXT NOT NULL,
  collector_versions_json TEXT NOT NULL DEFAULT '{}',
  coverage_limitations_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'RETIRED')),
  created_at TEXT NOT NULL,
  retired_at TEXT
);

CREATE TABLE IF NOT EXISTS scan_baseline_entries (
  baseline_id TEXT NOT NULL REFERENCES scan_baselines(baseline_id) ON DELETE CASCADE,
  entry_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  canonical_path TEXT,
  size_bytes INTEGER,
  modified_at TEXT,
  sha256 TEXT,
  signature_status TEXT,
  product_name TEXT,
  version TEXT,
  attributes_json TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (baseline_id, entry_key)
);

CREATE TABLE IF NOT EXISTS scan_baseline_comparisons (
  comparison_id TEXT PRIMARY KEY,
  baseline_id TEXT NOT NULL REFERENCES scan_baselines(baseline_id) ON DELETE CASCADE,
  baseline_scan_id TEXT NOT NULL,
  scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
  compatible INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  payload_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scanner_jobs_status ON scanner_jobs(status);
CREATE INDEX IF NOT EXISTS idx_scanner_jobs_created_at ON scanner_jobs(created_at);
CREATE INDEX IF NOT EXISTS idx_scan_process_evidence_scan ON scan_process_evidence(scan_id, process_id);
CREATE INDEX IF NOT EXISTS idx_scanner_findings_scan ON scanner_findings(scan_id);
CREATE INDEX IF NOT EXISTS idx_scan_events_scan ON scan_events(scan_id, seq);
CREATE INDEX IF NOT EXISTS idx_scan_emulator_evidence_scan ON scan_emulator_evidence(scan_id, family);
CREATE INDEX IF NOT EXISTS idx_scan_emulator_file_evidence_scan
  ON scan_emulator_file_evidence(scan_id, installation_evidence_id, relative_path);
CREATE INDEX IF NOT EXISTS idx_scan_file_integrity_assessments_scan
  ON scan_file_integrity_assessments(scan_id, classification, assessment_id);
CREATE INDEX IF NOT EXISTS idx_scan_security_observations_scan
  ON scan_security_observations(scan_id, category, observation_id);
CREATE INDEX IF NOT EXISTS idx_scan_startup_entries_scan
  ON scan_startup_entries(scan_id, source, entry_id);
CREATE INDEX IF NOT EXISTS idx_scan_history_changes_scan
  ON scan_history_changes(scan_id, domain, category, change_id);
CREATE INDEX IF NOT EXISTS idx_scan_history_comparisons_previous
  ON scan_history_comparisons(previous_scan_id);
CREATE INDEX IF NOT EXISTS idx_scan_module_status_scan
  ON scan_module_status(scan_id, module);
CREATE INDEX IF NOT EXISTS idx_scan_ai_analyses_scan
  ON scan_ai_analyses(scan_id, created_at);
CREATE INDEX IF NOT EXISTS idx_scan_investigation_reports_scan
  ON scan_investigation_reports(scan_id, schema_version);
`;

export const SCANNER_SCHEMA_VERSION = 3;

/**
 * Phase 3A — additive, idempotent migrations.
 *
 * The scanner schema is created with `CREATE TABLE IF NOT EXISTS`, so a
 * database that predates a column needs an explicit, versioned migration.
 * Every migration is additive: no table is recreated, no row is deleted and no
 * historical value is rewritten. A historical scan whose game profile is
 * unknown keeps `NULL` — it is never guessed.
 */
const SCANNER_MIGRATIONS: ReadonlyArray<{
  version: number;
  description: string;
  apply: (db: DatabaseSync) => void;
}> = [
  {
    version: 1,
    description: "baseline: the initial Phase 2A schema",
    apply: () => {
      // The Phase 2A tables are created by SCANNER_SCHEMA itself.
    },
  },
  {
    version: 2,
    description:
      "history: the Phase 2C.3 historical comparison tables (created by SCANNER_SCHEMA)",
    apply: () => {
      // The Phase 2C.3 tables are created by SCANNER_SCHEMA itself.
    },
  },
  {
    version: 3,
    description: "game profile: scanner_jobs.game_profile (Phase 3A)",
    apply: (db) => {
      const columns = db.prepare("PRAGMA table_info(scanner_jobs)").all() as {
        name: string;
      }[];
      const exists = columns.some((column) => column.name === "game_profile");
      if (exists) return;
      db.exec(
        `ALTER TABLE scanner_jobs ADD COLUMN game_profile TEXT
         CHECK (game_profile IS NULL OR game_profile IN (
           'minecraft_java', 'call_of_duty_mobile', 'free_fire', 'bgmi', 'valorant'
         ))`,
      );
    },
  },
  {
    version: 4,
    description: "game rule set: scanner_findings.game_profile + rule_set_version (Phase 3B)",
    apply: (db) => {
      const columns = db.prepare("PRAGMA table_info(scanner_findings)").all() as {
        name: string;
      }[];
      if (!columns.some((column) => column.name === "game_profile")) {
        db.exec(
          `ALTER TABLE scanner_findings ADD COLUMN game_profile TEXT
           CHECK (game_profile IS NULL OR game_profile IN (
             'minecraft_java', 'call_of_duty_mobile', 'free_fire', 'bgmi', 'valorant'
           ))`,
        );
      }
      if (!columns.some((column) => column.name === "rule_set_version")) {
        db.exec("ALTER TABLE scanner_findings ADD COLUMN rule_set_version TEXT");
      }
    },
  },
  {
    version: 5,
    description: "evidence coverage: scan_evidence_coverage (Phase 4A)",
    apply: (db) => {
      const columns = db.prepare("PRAGMA table_info(scan_evidence_coverage)").all() as {
        name: string;
      }[];
      if (columns.length > 0) return;
      db.exec(
        `CREATE TABLE IF NOT EXISTS scan_evidence_coverage (
           scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
           source_id TEXT NOT NULL,
           label TEXT NOT NULL,
           status TEXT NOT NULL,
           required INTEGER NOT NULL DEFAULT 0,
           started_at TEXT,
           completed_at TEXT,
           duration_ms INTEGER,
           evidence_count INTEGER NOT NULL DEFAULT 0,
           failure_reason TEXT,
           limitations_json TEXT NOT NULL DEFAULT '[]',
           details_json TEXT NOT NULL DEFAULT '{}',
           PRIMARY KEY (scan_id, source_id)
         )`,
      );
    },
  },
  {
    version: 6,
    description: "user baselines: scan_baselines + entries + comparisons (Phase 4C)",
    apply: (db) => {
      db.exec(
        `CREATE TABLE IF NOT EXISTS scan_baselines (
           baseline_id TEXT PRIMARY KEY,
           scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
           game_profile TEXT,
           profile_schema_version TEXT NOT NULL,
           rule_set_version TEXT NOT NULL,
           collector_versions_json TEXT NOT NULL DEFAULT '{}',
           coverage_limitations_json TEXT NOT NULL DEFAULT '[]',
           status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'RETIRED')),
           created_at TEXT NOT NULL,
           retired_at TEXT
         )`,
      );
      db.exec(
        `CREATE TABLE IF NOT EXISTS scan_baseline_entries (
           baseline_id TEXT NOT NULL REFERENCES scan_baselines(baseline_id) ON DELETE CASCADE,
           entry_key TEXT NOT NULL,
           kind TEXT NOT NULL,
           label TEXT NOT NULL,
           canonical_path TEXT,
           size_bytes INTEGER,
           modified_at TEXT,
           sha256 TEXT,
           signature_status TEXT,
           product_name TEXT,
           version TEXT,
           attributes_json TEXT NOT NULL DEFAULT '{}',
           PRIMARY KEY (baseline_id, entry_key)
         )`,
      );
      db.exec(
        `CREATE TABLE IF NOT EXISTS scan_baseline_comparisons (
           comparison_id TEXT PRIMARY KEY,
           baseline_id TEXT NOT NULL REFERENCES scan_baselines(baseline_id) ON DELETE CASCADE,
           baseline_scan_id TEXT NOT NULL,
           scan_id TEXT NOT NULL REFERENCES scanner_jobs(scan_id) ON DELETE CASCADE,
           compatible INTEGER NOT NULL DEFAULT 0,
           created_at TEXT NOT NULL,
           payload_json TEXT NOT NULL
         )`,
      );
    },
  },
  {
    version: 7,
    description:
      "emulator targets: four-family major-line model (legacy payloads are normalized on read; no stored row is rewritten)",
    apply: () => {
      // Legacy msi-app-player / 5.4 / any emulator payloads are normalized by
      // the row parsers so existing scans remain readable and comparable.
    },
  },
];

function migrateScannerSchema(db: DatabaseSync): void {
  db.exec(
    `CREATE TABLE IF NOT EXISTS scanner_schema_migrations (
       version INTEGER PRIMARY KEY,
       description TEXT NOT NULL,
       applied_at TEXT NOT NULL
     )`,
  );
  const applied = new Set(
    (
      db.prepare("SELECT version FROM scanner_schema_migrations").all() as { version: number }[]
    ).map((row) => row.version),
  );
  const record = db.prepare(
    "INSERT INTO scanner_schema_migrations (version, description, applied_at) VALUES (?, ?, ?)",
  );
  for (const migration of SCANNER_MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    migration.apply(db);
    record.run(migration.version, migration.description, new Date().toISOString());
  }
}

type ScannerJobRow = {
  scan_id: string;
  status: string;
  platform: string;
  scanner_version: string;
  collector_provenance: string;
  game_profile: string | null;
  progress_stage: string | null;
  checks_attempted: number;
  checks_completed: number;
  process_count: number;
  findings_count: number;
  warnings_json: string;
  limitations_json: string;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
};

type EvidenceRow = {
  evidence_id: string;
  scan_id: string;
  process_id: number;
  payload_json: string;
  source: string;
};

type FindingRow = {
  finding_id: string;
  scan_id: string;
  rule_id: string;
  category: string;
  severity: string;
  title: string;
  payload_json: string;
  created_at: string;
};

type ScanEventRow = {
  scan_id: string;
  seq: number;
  kind: string;
  text: string;
  created_at: string;
};

type EmulatorEvidenceRow = {
  evidence_id: string;
  scan_id: string;
  family: string;
  payload_json: string;
  source: string;
};

type EmulatorDiscoveryRow = {
  scan_id: string;
  status: string;
  payload_json: string;
  discovered_at: string;
};

type EmulatorFileEvidenceRow = {
  evidence_id: string;
  scan_id: string;
  installation_evidence_id: string;
  family: string;
  relative_path: string;
  hash_state: string;
  signature_status: string;
  payload_json: string;
  source: string;
  collected_at: string;
};

type BaselineStateRow = {
  scan_id: string;
  status: string;
  catalog_id: string;
  provenance: string;
  payload_json: string;
  loaded_at: string;
};

type IntegrityAssessmentRow = {
  assessment_id: string;
  scan_id: string;
  file_evidence_id: string;
  installation_evidence_id: string;
  classification: string;
  confidence: string;
  payload_json: string;
  created_at: string;
};

type SecurityPostureRow = {
  scan_id: string;
  status: string;
  payload_json: string;
  inspected_at: string;
};

type SecurityObservationRow = {
  observation_id: string;
  scan_id: string;
  category: string;
  source: string;
  value_status: string;
  payload_json: string;
  collected_at: string;
};

type StartupInspectionRow = {
  scan_id: string;
  status: string;
  payload_json: string;
  inspected_at: string;
};

type StartupEntryRow = {
  entry_id: string;
  scan_id: string;
  source: string;
  category: string;
  entry_type: string;
  collection_status: string;
  payload_json: string;
  collected_at: string;
};

type HistoryComparisonRow = {
  scan_id: string;
  previous_scan_id: string | null;
  status: string;
  change_count: number;
  payload_json: string;
  created_at: string;
};

type HistoryChangeRow = {
  change_id: string;
  scan_id: string;
  previous_scan_id: string | null;
  domain: string;
  category: string;
  payload_json: string;
  created_at: string;
};

type ScanModuleStatusRow = {
  scan_id: string;
  module: string;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  duration_ms: number | null;
  observed_count: number;
  checked_count: number;
  skipped_reason: string | null;
  detail: string | null;
  limitations_json: string;
  warnings_json: string;
  updated_at: string;
};

type ScanAiAnalysisRow = {
  analysis_id: string;
  scan_id: string;
  analysis_type: string;
  provider: string;
  model: string;
  prompt_version: number;
  schema_version: number;
  evidence_ids_json: string;
  status: string;
  result_json: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
};

type InvestigationReportRow = {
  report_id: string;
  scan_id: string;
  schema_version: number;
  status: string;
  payload_json: string;
  created_at: string;
};

type EvidenceCoverageRow = {
  scan_id: string;
  source_id: string;
  label: string;
  status: string;
  required: number;
  started_at: string | null;
  completed_at: string | null;
  duration_ms: number | null;
  evidence_count: number;
  failure_reason: string | null;
  limitations_json: string;
  details_json: string;
};

type BaselineRow = {
  baseline_id: string;
  scan_id: string;
  game_profile: string | null;
  profile_schema_version: string;
  rule_set_version: string;
  collector_versions_json: string;
  coverage_limitations_json: string;
  status: string;
  created_at: string;
  retired_at: string | null;
};

type BaselineEntryRow = {
  baseline_id: string;
  entry_key: string;
  kind: string;
  label: string;
  canonical_path: string | null;
  size_bytes: number | null;
  modified_at: string | null;
  sha256: string | null;
  signature_status: string | null;
  product_name: string | null;
  version: string | null;
  attributes_json: string;
};

type BaselineComparisonRow = {
  comparison_id: string;
  baseline_id: string;
  baseline_scan_id: string;
  scan_id: string;
  compatible: number;
  created_at: string;
  payload_json: string;
};

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function rowToJob(row: ScannerJobRow): ScanJob {
  const candidate = {
    scanId: row.scan_id,
    status: row.status,
    platform: row.platform,
    scannerVersion: row.scanner_version,
    collectorProvenance: row.collector_provenance,
    gameProfile: (row.game_profile ?? null) as ScanGameProfile | null,
    progress:
      row.progress_stage === null
        ? null
        : {
            stage: row.progress_stage,
            stageIndex: SCAN_PROGRESS_STAGES.indexOf(
              row.progress_stage as (typeof SCAN_PROGRESS_STAGES)[number],
            ),
            totalStages: SCAN_PROGRESS_STAGES.length,
          },
    checksAttempted: row.checks_attempted,
    checksCompleted: row.checks_completed,
    processCount: row.process_count,
    findingsCount: row.findings_count,
    warnings: parseJson<unknown[]>(row.warnings_json, []),
    limitations: parseJson<unknown[]>(row.limitations_json, []),
    error:
      row.error_code !== null || row.error_message !== null
        ? { code: row.error_code ?? "UNKNOWN", message: row.error_message ?? "" }
        : null,
    createdAt: row.created_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
  const parsed = scanJobSchema.safeParse(candidate);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(
      `Stored scan job "${row.scan_id}" does not match the scanner contract (${first?.path.join(".") ?? "unknown"}).`,
    );
  }
  return parsed.data;
}

function rowToEvidence(row: EvidenceRow): ProcessEvidence {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored evidence "${row.evidence_id}" is not valid JSON.`);
  }
  return parseProcessEvidenceContract(payload);
}

function rowToFinding(row: FindingRow): Finding {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored finding "${row.finding_id}" is not valid JSON.`);
  }
  return parseFindingContract(payload);
}

function rowToEmulatorEvidence(row: EmulatorEvidenceRow): EmulatorInstallationEvidence {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored emulator evidence "${row.evidence_id}" is not valid JSON.`);
  }
  return parseEmulatorInstallationContract(normalizeStoredEmulatorInstallation(payload));
}

function rowToEmulatorDiscovery(
  row: EmulatorDiscoveryRow,
  installations: readonly EmulatorInstallationEvidence[] = [],
): EmulatorDiscoveryResult {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored emulator discovery "${row.scan_id}" is not valid JSON.`);
  }
  return parseEmulatorDiscoveryContract(
    normalizeStoredEmulatorDiscovery(payload, installations),
  );
}

function rowToEmulatorFileEvidence(
  row: EmulatorFileEvidenceRow,
  installations: ReadonlyMap<string, EmulatorInstallationEvidence> = new Map(),
): EmulatorFileEvidence {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored emulator file evidence "${row.evidence_id}" is not valid JSON.`);
  }
  const installationEvidenceId =
    typeof payload === "object" &&
    payload !== null &&
    "installationEvidenceId" in payload &&
    typeof payload.installationEvidenceId === "string"
      ? payload.installationEvidenceId
      : row.installation_evidence_id;
  const resolvedFamily =
    installations.get(installationEvidenceId)?.family ??
    installations.get(row.installation_evidence_id)?.family ??
    null;
  return parseEmulatorFileEvidenceContract(
    normalizeStoredEmulatorFileEvidence(payload, resolvedFamily),
  );
}

function rowToBaselineState(row: BaselineStateRow): BaselineState {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored baseline state "${row.scan_id}" is not valid JSON.`);
  }
  return parseBaselineStateContract(payload);
}

function rowToIntegrityAssessment(
  row: IntegrityAssessmentRow,
  installations: ReadonlyMap<string, EmulatorInstallationEvidence> = new Map(),
): FileIntegrityAssessment {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored integrity assessment "${row.assessment_id}" is not valid JSON.`);
  }
  const resolvedFamily =
    installations.get(row.installation_evidence_id)?.family ??
    (typeof payload === "object" &&
    payload !== null &&
    "installationEvidenceId" in payload &&
    typeof payload.installationEvidenceId === "string"
      ? installations.get(payload.installationEvidenceId)?.family
      : undefined) ??
    null;
  return parseFileIntegrityAssessmentContract(
    normalizeStoredIntegrityAssessment(payload, resolvedFamily),
  );
}

function rowToSecurityPosture(row: SecurityPostureRow): SecurityPosture {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored security posture "${row.scan_id}" is not valid JSON.`);
  }
  return parseSecurityPostureContract(payload);
}

function rowToSecurityObservation(row: SecurityObservationRow): SecurityObservation {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored security observation "${row.observation_id}" is not valid JSON.`);
  }
  return parseSecurityObservationContract(payload);
}

function rowToStartupInspection(row: StartupInspectionRow): StartupInspection {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored startup inspection "${row.scan_id}" is not valid JSON.`);
  }
  return parseStartupInspectionContract(payload);
}

function rowToStartupEntry(row: StartupEntryRow): StartupEntry {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored startup entry "${row.entry_id}" is not valid JSON.`);
  }
  return parseStartupEntryContract(payload);
}

function rowToHistoryComparison(row: HistoryComparisonRow): HistoryComparison {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored history comparison "${row.scan_id}" is not valid JSON.`);
  }
  return parseHistoryComparisonContract(payload);
}

function rowToHistoryChange(
  row: HistoryChangeRow,
  installations: readonly EmulatorInstallationEvidence[] = [],
): HistoryChange {
  let payload: unknown;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    throw new Error(`Stored history change "${row.change_id}" is not valid JSON.`);
  }
  return parseHistoryChangeContract(normalizeStoredHistoryChange(payload, installations));
}

function rowToScanModuleStatus(row: ScanModuleStatusRow): ScanModuleStatusRecord {
  return parseScanModuleStatusContract({
    scanId: row.scan_id,
    module: row.module,
    status: row.status,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    durationMs: row.duration_ms,
    observedCount: row.observed_count,
    checkedCount: row.checked_count,
    skippedReason: row.skipped_reason,
    detail: row.detail,
    limitations: parseJson<string[]>(row.limitations_json, []),
    warnings: parseJson<string[]>(row.warnings_json, []),
  });
}

function rowToEvidenceCoverage(
  row: EvidenceCoverageRow,
  installations: readonly EmulatorInstallationEvidence[] = [],
): ScanEvidenceCoverage {
  const candidate = {
    scanId: row.scan_id,
    sourceId: row.source_id,
    label: row.label,
    status: row.status,
    required: row.required === 1,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    durationMs: row.duration_ms,
    evidenceCount: row.evidence_count,
    failureReason: row.failure_reason,
    limitations: parseJson<string[]>(row.limitations_json, []),
    details: parseJson<Record<string, string | number | boolean | null>>(row.details_json, {}),
  };
  return parseScanEvidenceCoverageContract(
    normalizeStoredCoverageRecord(
      candidate as Record<string, unknown>,
      installations,
    ) as typeof candidate,
  );
}

function rowToBaseline(row: BaselineRow): Baseline {
  return parseBaseline({
    baselineId: row.baseline_id,
    scanId: row.scan_id,
    gameProfile: row.game_profile,
    profileSchemaVersion: row.profile_schema_version,
    ruleSetVersion: row.rule_set_version,
    collectorVersions: parseJson<Record<string, string>>(row.collector_versions_json, {}),
    coverageLimitations: parseJson<string[]>(row.coverage_limitations_json, []),
    status: row.status,
    createdAt: row.created_at,
    retiredAt: row.retired_at,
    entryCount: 0,
  });
}

function rowToBaselineEntry(
  row: BaselineEntryRow,
  installations: readonly EmulatorInstallationEvidence[] = [],
): BaselineEntry {
  const candidate = {
    key: row.entry_key,
    kind: row.kind,
    label: row.label,
    canonicalPath: row.canonical_path,
    sizeBytes: row.size_bytes,
    modifiedAt: row.modified_at,
    sha256: row.sha256,
    signatureStatus: row.signature_status,
    productName: row.product_name,
    version: row.version,
    attributes: parseJson<Record<string, string>>(row.attributes_json, {}),
  };
  return parseBaselineEntry(normalizeStoredBaselineEntry(candidate, installations));
}

function rowToScanAiAnalysis(row: ScanAiAnalysisRow): ScanAiAnalysis {
  return parseScanAiAnalysisContract({
    analysisId: row.analysis_id,
    scanId: row.scan_id,
    analysisType: row.analysis_type,
    provider: row.provider,
    model: row.model,
    promptVersion: row.prompt_version,
    schemaVersion: row.schema_version,
    evidenceIds: parseJson<string[]>(row.evidence_ids_json, []),
    status: row.status,
    result: row.result_json === null ? null : parseJson<unknown>(row.result_json, null),
    errorCode: row.error_code,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  });
}

function rowToScanEvent(row: ScanEventRow): ScanEvent {  const parsed = scanEventSchema.safeParse({
    seq: row.seq,
    kind: row.kind,
    text: row.text,
    createdAt: row.created_at,
  });
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(
      `Stored scan event "${row.scan_id}#${row.seq}" does not match the event contract (${first?.path.join(".") ?? "unknown"}).`,
    );
  }
  return parsed.data;
}

export function ensureScannerSchema(db: DatabaseSync): void {
  db.exec(SCANNER_SCHEMA);
  migrateScannerSchema(db);
}

function runInTransaction(db: DatabaseSync, work: () => void): void {
  // Phase 2E.3: an immediate transaction takes the write lock up front, so a
  // concurrent writer waits for the bounded busy timeout instead of failing
  // with a mid-transaction "database is locked" error.
  db.exec("BEGIN IMMEDIATE");
  try {
    work();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/**
 * SQLite implementation of the scanner persistence port. Writes are
 * transactional; evidence and finding appends are idempotent by primary key
 * (concurrent or repeated collection of the same process cannot create
 * duplicates). Every job write re-validates the full job against the
 * contract, so a stored job can never silently violate lifecycle invariants.
 */
export function createScannerPersistence(db: DatabaseSync): ScanPersistencePort {
  function loadInstallationMap(
    scanId: string,
  ): Map<string, EmulatorInstallationEvidence> {
    const rows = db
      .prepare("SELECT * FROM scan_emulator_evidence WHERE scan_id = ?")
      .all(scanId) as unknown as EmulatorEvidenceRow[];
    const map = new Map<string, EmulatorInstallationEvidence>();
    for (const row of rows) {
      const installation = rowToEmulatorEvidence(row);
      map.set(installation.evidenceId, installation);
    }
    return map;
  }

  function loadInstallationsForScans(
    scanIds: Iterable<string>,
  ): EmulatorInstallationEvidence[] {
    const installations = new Map<string, EmulatorInstallationEvidence>();
    for (const candidateScanId of new Set(scanIds)) {
      for (const installation of loadInstallationMap(candidateScanId).values()) {
        installations.set(installation.evidenceId, installation);
      }
    }
    return [...installations.values()];
  }

  function writeJob(job: ScanJob): void {
    db.prepare(
      `INSERT INTO scanner_jobs (
        scan_id, status, platform, scanner_version, collector_provenance,
        game_profile,
        progress_stage, checks_attempted, checks_completed, process_count,
        findings_count, warnings_json, limitations_json, error_code,
        error_message, created_at, started_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(scan_id) DO UPDATE SET
        status = excluded.status,
        platform = excluded.platform,
        scanner_version = excluded.scanner_version,
        collector_provenance = excluded.collector_provenance,
        game_profile = excluded.game_profile,
        progress_stage = excluded.progress_stage,
        checks_attempted = excluded.checks_attempted,
        checks_completed = excluded.checks_completed,
        process_count = excluded.process_count,
        findings_count = excluded.findings_count,
        warnings_json = excluded.warnings_json,
        limitations_json = excluded.limitations_json,
        error_code = excluded.error_code,
        error_message = excluded.error_message,
        created_at = excluded.created_at,
        started_at = excluded.started_at,
        completed_at = excluded.completed_at`,
    ).run(
      job.scanId,
      job.status,
      job.platform,
      job.scannerVersion,
      job.collectorProvenance,
      job.gameProfile ?? null,
      job.progress?.stage ?? null,
      job.checksAttempted,
      job.checksCompleted,
      job.processCount,
      job.findingsCount,
      JSON.stringify(job.warnings),
      JSON.stringify(job.limitations),
      job.error?.code ?? null,
      job.error?.message ?? null,
      job.createdAt,
      job.startedAt,
      job.completedAt,
    );
  }

  return {
    async createJob(job) {
      const existing = db
        .prepare("SELECT scan_id FROM scanner_jobs WHERE scan_id = ?")
        .get(job.scanId);
      if (existing) {
        throw new Error(`Scan job "${job.scanId}" already exists.`);
      }
      writeJob(job);
    },

    async updateJob(scanId, patch) {
      const current = db
        .prepare("SELECT * FROM scanner_jobs WHERE scan_id = ?")
        .get(scanId) as ScannerJobRow | undefined;
      if (!current) {
        throw new Error(`Scan job "${scanId}" does not exist.`);
      }
      const merged = scanJobSchema.parse({ ...rowToJob(current), ...patch });
      writeJob(merged);
    },

    async getJob(scanId) {
      const row = db
        .prepare("SELECT * FROM scanner_jobs WHERE scan_id = ?")
        .get(scanId) as ScannerJobRow | undefined;
      return row ? rowToJob(row) : null;
    },

    async listJobs({ limit }) {
      const rows = db
        .prepare("SELECT * FROM scanner_jobs ORDER BY created_at DESC, scan_id DESC LIMIT ?")
        .all(limit) as unknown as ScannerJobRow[];
      return rows.map(rowToJob);
    },

    async findPreviousCompletedScan({ scanId, createdAt }) {
      const row = db
        .prepare(
          `SELECT * FROM scanner_jobs
           WHERE scan_id <> ?
             AND status IN ('COMPLETED', 'COMPLETED_WITH_WARNINGS')
             AND (created_at < ? OR (created_at = ? AND scan_id < ?))
           ORDER BY created_at DESC, scan_id DESC
           LIMIT 1`,
        )
        .get(scanId, createdAt, createdAt, scanId) as ScannerJobRow | undefined;
      return row ? rowToJob(row) : null;
    },

    async appendProcessEvidence(scanId, processes) {
      if (processes.length === 0) {
        return;
      }
      const insert = db.prepare(
        `INSERT INTO scan_process_evidence (
          evidence_id, scan_id, process_id, is_executable_evidence, payload_json, source
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(evidence_id) DO NOTHING`,
      );
      runInTransaction(db, () => {
        for (const evidence of processes) {
          const validated = parseProcessEvidenceContract(evidence);
          insert.run(
            validated.evidenceId,
            scanId,
            validated.processId,
            validated.executable !== null ? 1 : 0,
            JSON.stringify(validated),
            validated.source,
          );
        }
      });
    },

    async appendFindings(scanId, findings) {
      if (findings.length === 0) {
        return;
      }
      const insert = db.prepare(
        `INSERT INTO scanner_findings (
          finding_id, scan_id, rule_id, category, severity, title,
          game_profile, rule_set_version, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(finding_id) DO NOTHING`,
      );
      runInTransaction(db, () => {
        for (const finding of findings) {
          const validated = parseFindingContract(finding);
          insert.run(
            validated.findingId,
            scanId,
            validated.ruleId,
            validated.category,
            validated.severity,
            validated.title,
            validated.gameProfile ?? null,
            validated.ruleSetVersion ?? null,
            JSON.stringify(validated),
            validated.createdAt,
          );
        }
      });
    },

    async listProcessEvidence(scanId, { limit, offset }) {
      const rows = db
        .prepare(
          `SELECT * FROM scan_process_evidence
           WHERE scan_id = ?
           ORDER BY process_id ASC, evidence_id ASC
           LIMIT ? OFFSET ?`,
        )
        .all(scanId, limit, offset) as unknown as EvidenceRow[];
      return rows.map(rowToEvidence);
    },

    async listFindings(scanId) {
      const rows = db
        .prepare("SELECT * FROM scanner_findings WHERE scan_id = ? ORDER BY created_at ASC, finding_id ASC")
        .all(scanId) as unknown as FindingRow[];
      return rows.map(rowToFinding);
    },

    async appendEmulatorEvidence(scanId, installations) {
      if (installations.length === 0) {
        return;
      }
      const insert = db.prepare(
        `INSERT INTO scan_emulator_evidence (
          evidence_id, scan_id, family, payload_json, source
        ) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(evidence_id) DO NOTHING`,
      );
      runInTransaction(db, () => {
        for (const evidence of installations) {
          const validated = parseEmulatorInstallationContract(evidence);
          insert.run(
            validated.evidenceId,
            scanId,
            validated.family,
            JSON.stringify(validated),
            validated.source,
          );
        }
      });
    },

    async listEmulatorEvidence(scanId) {
      const rows = db
        .prepare(
          `SELECT * FROM scan_emulator_evidence
           WHERE scan_id = ?
           ORDER BY family ASC, evidence_id ASC`,
        )
        .all(scanId) as unknown as EmulatorEvidenceRow[];
      return rows.map(rowToEmulatorEvidence);
    },

    async saveEmulatorDiscovery(scanId, discovery) {
      const validated = parseEmulatorDiscoveryContract(discovery);
      db.prepare(
        `INSERT INTO scanner_emulator_discovery (scan_id, status, payload_json, discovered_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(scan_id) DO UPDATE SET
           status = excluded.status,
           payload_json = excluded.payload_json,
           discovered_at = excluded.discovered_at`,
      ).run(scanId, validated.status, JSON.stringify(validated), validated.completedAt);
    },

    async getEmulatorDiscovery(scanId) {
      const row = db
        .prepare("SELECT * FROM scanner_emulator_discovery WHERE scan_id = ?")
        .get(scanId) as EmulatorDiscoveryRow | undefined;
      if (!row) return null;
      const installations = [...loadInstallationMap(scanId).values()];
      return rowToEmulatorDiscovery(row, installations);
    },

    async appendEmulatorFileEvidence(scanId, files) {
      if (files.length === 0) {
        return;
      }
      const insert = db.prepare(
        `INSERT INTO scan_emulator_file_evidence (
          evidence_id, scan_id, installation_evidence_id, family, relative_path,
          hash_state, signature_status, payload_json, source, collected_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(evidence_id) DO NOTHING`,
      );
      runInTransaction(db, () => {
        for (const evidence of files) {
          const validated = parseEmulatorFileEvidenceContract(evidence);
          insert.run(
            validated.evidenceId,
            scanId,
            validated.installationEvidenceId,
            validated.family,
            validated.relativePath,
            validated.hash.state,
            validated.signature.status,
            JSON.stringify(validated),
            validated.source,
            validated.collectedAt,
          );
        }
      });
    },

    async listEmulatorFileEvidence(scanId, { limit, offset, installationEvidenceId }) {
      const rows =
        installationEvidenceId === undefined || installationEvidenceId === null
          ? (db
              .prepare(
                `SELECT * FROM scan_emulator_file_evidence
                 WHERE scan_id = ?
                 ORDER BY family ASC, installation_evidence_id ASC, relative_path ASC, evidence_id ASC
                 LIMIT ? OFFSET ?`,
              )
              .all(scanId, limit, offset) as unknown as EmulatorFileEvidenceRow[])
          : (db
              .prepare(
                `SELECT * FROM scan_emulator_file_evidence
                 WHERE scan_id = ? AND installation_evidence_id = ?
                 ORDER BY family ASC, installation_evidence_id ASC, relative_path ASC, evidence_id ASC
                 LIMIT ? OFFSET ?`,
              )
              .all(scanId, installationEvidenceId, limit, offset) as unknown as EmulatorFileEvidenceRow[]);
      const installations = loadInstallationMap(scanId);
      return rows.map((row) => rowToEmulatorFileEvidence(row, installations));
    },

    async saveBaselineState(scanId, state) {
      const validated = parseBaselineStateContract(state);
      db.prepare(
        `INSERT INTO scan_baseline_states (
          scan_id, status, catalog_id, provenance, payload_json, loaded_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(scan_id) DO UPDATE SET
          status = excluded.status,
          catalog_id = excluded.catalog_id,
          provenance = excluded.provenance,
          payload_json = excluded.payload_json,
          loaded_at = excluded.loaded_at`,
      ).run(
        scanId,
        validated.status,
        validated.catalogId,
        validated.provenance,
        JSON.stringify(validated),
        validated.loadedAt,
      );
    },

    async getBaselineState(scanId) {
      const row = db
        .prepare("SELECT * FROM scan_baseline_states WHERE scan_id = ?")
        .get(scanId) as BaselineStateRow | undefined;
      return row ? rowToBaselineState(row) : null;
    },

    async appendIntegrityAssessments(scanId, assessments) {
      if (assessments.length === 0) {
        return;
      }
      const insert = db.prepare(
        `INSERT INTO scan_file_integrity_assessments (
          assessment_id, scan_id, file_evidence_id, installation_evidence_id,
          classification, confidence, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(assessment_id) DO NOTHING`,
      );
      runInTransaction(db, () => {
        for (const assessment of assessments) {
          const validated = parseFileIntegrityAssessmentContract(assessment);
          insert.run(
            validated.assessmentId,
            scanId,
            validated.fileEvidenceId,
            validated.installationEvidenceId,
            validated.classification,
            validated.confidence,
            JSON.stringify(validated),
            validated.createdAt,
          );
        }
      });
    },

    async listIntegrityAssessments(scanId, { limit, offset }) {
      const rows = db
        .prepare(
          `SELECT * FROM scan_file_integrity_assessments
           WHERE scan_id = ?
           ORDER BY created_at ASC, assessment_id ASC
           LIMIT ? OFFSET ?`,
        )
        .all(scanId, limit, offset) as unknown as IntegrityAssessmentRow[];
      const installations = loadInstallationMap(scanId);
      return rows.map((row) => rowToIntegrityAssessment(row, installations));
    },

    async saveSecurityPosture(scanId, posture) {
      const validated = parseSecurityPostureContract(posture);
      db.prepare(
        `INSERT INTO scan_security_posture (scan_id, status, payload_json, inspected_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(scan_id) DO UPDATE SET
           status = excluded.status,
           payload_json = excluded.payload_json,
           inspected_at = excluded.inspected_at`,
      ).run(scanId, validated.status, JSON.stringify(validated), validated.inspectedAt);
    },

    async getSecurityPosture(scanId) {
      const row = db
        .prepare("SELECT * FROM scan_security_posture WHERE scan_id = ?")
        .get(scanId) as SecurityPostureRow | undefined;
      return row ? rowToSecurityPosture(row) : null;
    },

    async appendSecurityObservations(scanId, observations) {
      if (observations.length === 0) {
        return;
      }
      const insert = db.prepare(
        `INSERT INTO scan_security_observations (
          observation_id, scan_id, category, source, value_status, payload_json, collected_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(observation_id) DO NOTHING`,
      );
      runInTransaction(db, () => {
        for (const observation of observations) {
          const validated = parseSecurityObservationContract(observation);
          insert.run(
            validated.observationId,
            scanId,
            validated.category,
            validated.source,
            validated.valueStatus,
            JSON.stringify(validated),
            validated.collectedAt,
          );
        }
      });
    },

    async listSecurityObservations(scanId, { limit, offset }) {
      const rows = db
        .prepare(
          `SELECT * FROM scan_security_observations
           WHERE scan_id = ?
           ORDER BY rowid ASC, observation_id ASC
           LIMIT ? OFFSET ?`,
        )
        .all(scanId, limit, offset) as unknown as SecurityObservationRow[];
      return rows.map(rowToSecurityObservation);
    },

    async saveStartupInspection(scanId, inspection) {
      const validated = parseStartupInspectionContract(inspection);
      db.prepare(
        `INSERT INTO scan_startup_inspections (scan_id, status, payload_json, inspected_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(scan_id) DO UPDATE SET
           status = excluded.status,
           payload_json = excluded.payload_json,
           inspected_at = excluded.inspected_at`,
      ).run(scanId, validated.status, JSON.stringify(validated), validated.inspectedAt);
    },

    async getStartupInspection(scanId) {
      const row = db
        .prepare("SELECT * FROM scan_startup_inspections WHERE scan_id = ?")
        .get(scanId) as StartupInspectionRow | undefined;
      return row ? rowToStartupInspection(row) : null;
    },

    async appendStartupEntries(scanId, entries) {
      if (entries.length === 0) {
        return;
      }
      const insert = db.prepare(
        `INSERT INTO scan_startup_entries (
          entry_id, scan_id, source, category, entry_type, collection_status, payload_json, collected_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(entry_id) DO NOTHING`,
      );
      runInTransaction(db, () => {
        for (const entry of entries) {
          const validated = parseStartupEntryContract(entry);
          insert.run(
            validated.entryId,
            scanId,
            validated.source,
            validated.category,
            validated.entryType,
            validated.collectionStatus,
            JSON.stringify(validated),
            validated.collectedAt,
          );
        }
      });
    },

    async listStartupEntries(scanId, { limit, offset }) {
      const rows = db
        .prepare(
          `SELECT * FROM scan_startup_entries
           WHERE scan_id = ?
           ORDER BY rowid ASC, entry_id ASC
           LIMIT ? OFFSET ?`,
        )
        .all(scanId, limit, offset) as unknown as StartupEntryRow[];
      return rows.map(rowToStartupEntry);
    },

    async saveHistoryComparison(scanId, comparison, changes) {
      const validatedComparison = parseHistoryComparisonContract(comparison);
      if (validatedComparison.scanId !== scanId) {
        throw new Error("History comparison scanId does not match its storage key.");
      }
      if (validatedComparison.changeCount !== changes.length) {
        throw new Error("History comparison changeCount does not match the supplied changes.");
      }
      const validatedChanges = changes.map((change) => {
        const validated = parseHistoryChangeContract(change);
        if (validated.scanId !== scanId) {
          throw new Error("History change scanId does not match its comparison.");
        }
        return validated;
      });
      const upsertComparison = db.prepare(
        `INSERT INTO scan_history_comparisons (
          scan_id, previous_scan_id, status, change_count, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(scan_id) DO UPDATE SET
          previous_scan_id = excluded.previous_scan_id,
          status = excluded.status,
          change_count = excluded.change_count,
          payload_json = excluded.payload_json,
          created_at = excluded.created_at`,
      );
      const insertChange = db.prepare(
        `INSERT INTO scan_history_changes (
          change_id, scan_id, previous_scan_id, domain, category, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(change_id) DO NOTHING`,
      );
      const deleteChanges = db.prepare("DELETE FROM scan_history_changes WHERE scan_id = ?");
      runInTransaction(db, () => {
        upsertComparison.run(
          scanId,
          validatedComparison.previousScanId,
          validatedComparison.status,
          validatedComparison.changeCount,
          JSON.stringify(validatedComparison),
          validatedComparison.createdAt,
        );
        deleteChanges.run(scanId);
        for (const change of validatedChanges) {
          insertChange.run(
            change.changeId,
            scanId,
            change.previousScanId,
            change.domain,
            change.category,
            JSON.stringify(change),
            change.createdAt,
          );
        }
      });
    },

    async getHistoryComparison(scanId) {
      const row = db
        .prepare("SELECT * FROM scan_history_comparisons WHERE scan_id = ?")
        .get(scanId) as HistoryComparisonRow | undefined;
      return row ? rowToHistoryComparison(row) : null;
    },

    async listHistoryChanges(scanId, { limit, offset }) {
      const rows = db
        .prepare(
          `SELECT * FROM scan_history_changes
           WHERE scan_id = ?
           ORDER BY rowid ASC, change_id ASC
           LIMIT ? OFFSET ?`,
        )
        .all(scanId, limit, offset) as unknown as HistoryChangeRow[];
      const scanIds = new Set<string>([scanId]);
      for (const row of rows) {
        if (typeof row.previous_scan_id === "string") {
          scanIds.add(row.previous_scan_id);
        }
      }
      const installations = loadInstallationsForScans(scanIds);
      return rows.map((row) => rowToHistoryChange(row, installations));
    },

    async saveScanModuleStatus(status) {
      const validated = parseScanModuleStatusContract(status);
      db.prepare(
        `INSERT INTO scan_module_status (
          scan_id, module, status, started_at, completed_at, duration_ms,
          observed_count, checked_count, skipped_reason, detail,
          limitations_json, warnings_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(scan_id, module) DO UPDATE SET
          status = excluded.status,
          started_at = excluded.started_at,
          completed_at = excluded.completed_at,
          duration_ms = excluded.duration_ms,
          observed_count = excluded.observed_count,
          checked_count = excluded.checked_count,
          skipped_reason = excluded.skipped_reason,
          detail = excluded.detail,
          limitations_json = excluded.limitations_json,
          warnings_json = excluded.warnings_json,
          updated_at = excluded.updated_at`,
      ).run(
        validated.scanId,
        validated.module,
        validated.status,
        validated.startedAt,
        validated.completedAt,
        validated.durationMs,
        validated.observedCount,
        validated.checkedCount,
        validated.skippedReason,
        validated.detail,
        JSON.stringify(validated.limitations),
        JSON.stringify(validated.warnings),
        validated.completedAt ?? validated.startedAt ?? new Date().toISOString(),
      );
    },

    async listScanModuleStatuses(scanId) {
      const rows = db
        .prepare(
          `SELECT * FROM scan_module_status
           WHERE scan_id = ?
           ORDER BY module ASC`,
        )
        .all(scanId) as unknown as ScanModuleStatusRow[];
      return rows.map(rowToScanModuleStatus);
    },

    async saveScanAnalysis(analysis) {
      const validated = parseScanAiAnalysisContract(analysis);
      db.prepare(
        `INSERT INTO scan_ai_analyses (
          analysis_id, scan_id, analysis_type, provider, model, prompt_version,
          schema_version, evidence_ids_json, status, result_json, error_code,
          error_message, created_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(analysis_id) DO UPDATE SET
          status = excluded.status,
          result_json = excluded.result_json,
          error_code = excluded.error_code,
          error_message = excluded.error_message,
          completed_at = excluded.completed_at`,
      ).run(
        validated.analysisId,
        validated.scanId,
        validated.analysisType,
        validated.provider,
        validated.model,
        validated.promptVersion,
        validated.schemaVersion,
        JSON.stringify(validated.evidenceIds),
        validated.status,
        validated.result === null ? null : JSON.stringify(validated.result),
        validated.errorCode,
        validated.errorMessage,
        validated.createdAt,
        validated.completedAt,
      );
    },

    async getScanAnalysis(analysisId) {
      const row = db
        .prepare("SELECT * FROM scan_ai_analyses WHERE analysis_id = ?")
        .get(analysisId) as ScanAiAnalysisRow | undefined;
      return row ? rowToScanAiAnalysis(row) : null;
    },

    async saveEvidenceCoverage(records) {
      if (records.length === 0) return;
      const insert = db.prepare(
        `INSERT INTO scan_evidence_coverage (
          scan_id, source_id, label, status, required, started_at, completed_at,
          duration_ms, evidence_count, failure_reason, limitations_json, details_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(scan_id, source_id) DO UPDATE SET
          label = excluded.label,
          status = excluded.status,
          required = excluded.required,
          started_at = excluded.started_at,
          completed_at = excluded.completed_at,
          duration_ms = excluded.duration_ms,
          evidence_count = excluded.evidence_count,
          failure_reason = excluded.failure_reason,
          limitations_json = excluded.limitations_json,
          details_json = excluded.details_json`,
      );
      runInTransaction(db, () => {
        for (const record of records) {
          const validated = parseScanEvidenceCoverageContract(record);
          insert.run(
            validated.scanId,
            validated.sourceId,
            validated.label,
            validated.status,
            validated.required ? 1 : 0,
            validated.startedAt,
            validated.completedAt,
            validated.durationMs,
            validated.evidenceCount,
            validated.failureReason,
            JSON.stringify(validated.limitations),
            JSON.stringify(validated.details),
          );
        }
      });
    },

    async listEvidenceCoverage(scanId) {
      const rows = db
        .prepare(
          `SELECT * FROM scan_evidence_coverage
           WHERE scan_id = ?
           ORDER BY source_id ASC`,
        )
        .all(scanId) as unknown as EvidenceCoverageRow[];
      const installations = [...loadInstallationMap(scanId).values()];
      return rows.map((row) => rowToEvidenceCoverage(row, installations));
    },

    async saveBaseline(baseline, entries) {
      const validated = parseBaseline(baseline);
      const validatedEntries = entries.map((entry) => parseBaselineEntry(entry));
      const insertBaseline = db.prepare(
        `INSERT INTO scan_baselines (
          baseline_id, scan_id, game_profile, profile_schema_version, rule_set_version,
          collector_versions_json, coverage_limitations_json, status, created_at, retired_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(baseline_id) DO UPDATE SET
          game_profile = excluded.game_profile,
          profile_schema_version = excluded.profile_schema_version,
          rule_set_version = excluded.rule_set_version,
          collector_versions_json = excluded.collector_versions_json,
          coverage_limitations_json = excluded.coverage_limitations_json,
          status = excluded.status,
          created_at = excluded.created_at,
          retired_at = excluded.retired_at`,
      );
      const deleteEntries = db.prepare(
        "DELETE FROM scan_baseline_entries WHERE baseline_id = ?",
      );
      const insertEntry = db.prepare(
        `INSERT INTO scan_baseline_entries (
          baseline_id, entry_key, kind, label, canonical_path, size_bytes, modified_at,
          sha256, signature_status, product_name, version, attributes_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(baseline_id, entry_key) DO UPDATE SET
          kind = excluded.kind,
          label = excluded.label,
          canonical_path = excluded.canonical_path,
          size_bytes = excluded.size_bytes,
          modified_at = excluded.modified_at,
          sha256 = excluded.sha256,
          signature_status = excluded.signature_status,
          product_name = excluded.product_name,
          version = excluded.version,
          attributes_json = excluded.attributes_json`,
      );
      runInTransaction(db, () => {
        insertBaseline.run(
          validated.baselineId,
          validated.scanId,
          validated.gameProfile,
          validated.profileSchemaVersion,
          validated.ruleSetVersion,
          JSON.stringify(validated.collectorVersions),
          JSON.stringify(validated.coverageLimitations),
          validated.status,
          validated.createdAt,
          validated.retiredAt,
        );
        deleteEntries.run(validated.baselineId);
        for (const entry of validatedEntries) {
          insertEntry.run(
            validated.baselineId,
            entry.key,
            entry.kind,
            entry.label,
            entry.canonicalPath,
            entry.sizeBytes,
            entry.modifiedAt,
            entry.sha256,
            entry.signatureStatus,
            entry.productName,
            entry.version,
            JSON.stringify(entry.attributes),
          );
        }
      });
    },

    async getBaseline(baselineId) {
      const row = db
        .prepare("SELECT * FROM scan_baselines WHERE baseline_id = ?")
        .get(baselineId) as BaselineRow | undefined;
      return row === undefined ? null : rowToBaseline(row);
    },

    async getActiveBaseline() {
      const row = db
        .prepare(
          `SELECT * FROM scan_baselines WHERE status = 'ACTIVE'
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get() as BaselineRow | undefined;
      return row === undefined ? null : rowToBaseline(row);
    },

    async listBaselineEntries(baselineId) {
      const rows = db
        .prepare(
          `SELECT * FROM scan_baseline_entries
           WHERE baseline_id = ?
           ORDER BY entry_key ASC`,
        )
        .all(baselineId) as unknown as BaselineEntryRow[];
      const baselineRow = db
        .prepare("SELECT scan_id FROM scan_baselines WHERE baseline_id = ?")
        .get(baselineId) as { scan_id: string } | undefined;
      const installations =
        baselineRow === undefined
          ? []
          : [...loadInstallationMap(baselineRow.scan_id).values()];
      return rows.map((row) => rowToBaselineEntry(row, installations));
    },

    async retireBaseline(baselineId, retiredAt) {
      db.prepare(
        "UPDATE scan_baselines SET status = 'RETIRED', retired_at = ? WHERE baseline_id = ?",
      ).run(retiredAt, baselineId);
    },

    async saveBaselineComparison(comparison) {
      const validated = parseBaselineComparison(comparison);
      db.prepare(
        `INSERT INTO scan_baseline_comparisons (
          comparison_id, baseline_id, baseline_scan_id, scan_id, compatible, created_at, payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(comparison_id) DO UPDATE SET
          compatible = excluded.compatible,
          created_at = excluded.created_at,
          payload_json = excluded.payload_json`,
      ).run(
        validated.comparisonId,
        validated.baselineId,
        validated.baselineScanId,
        validated.scanId,
        validated.compatible ? 1 : 0,
        validated.createdAt,
        JSON.stringify(validated),
      );
    },

    async getBaselineComparison(scanId, baselineId) {
      const row = db
        .prepare(
          `SELECT * FROM scan_baseline_comparisons
           WHERE scan_id = ? AND baseline_id = ?
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(scanId, baselineId) as BaselineComparisonRow | undefined;
      if (row === undefined) return null;
      let payload: unknown;
      try {
        payload = JSON.parse(row.payload_json);
      } catch {
        throw new Error(`Stored baseline comparison "${row.comparison_id}" is not valid JSON.`);
      }
      const comparison = payload as { baselineScanId?: unknown } | null;
      const families = new Set<string>();
      if (comparison !== null && typeof comparison === "object") {
        for (const candidateScanId of [comparison.baselineScanId, scanId]) {
          if (typeof candidateScanId !== "string") continue;
          for (const installation of loadInstallationMap(candidateScanId).values()) {
            if (installation.family === "msi-5" || installation.family === "msi-4") {
              families.add(installation.family);
            }
          }
        }
      }
      const resolvedMsiFamily =
        families.has("msi-4") && !families.has("msi-5") ? "msi-4" : "msi-5";
      return parseBaselineComparison(
        normalizeStoredBaselineComparison(payload, resolvedMsiFamily),
      );
    },

    async listScanAnalyses(scanId, { limit, offset }) {      const rows = db
        .prepare(
          `SELECT * FROM scan_ai_analyses
           WHERE scan_id = ?
           ORDER BY created_at DESC, analysis_id DESC
           LIMIT ? OFFSET ?`,
        )
        .all(scanId, limit, offset) as unknown as ScanAiAnalysisRow[];
      return rows.map(rowToScanAiAnalysis);
    },

    async saveInvestigationReport(report) {
      const validated = parseInvestigationReport(report);
      db.prepare(
        `INSERT INTO scan_investigation_reports (
          report_id, scan_id, schema_version, status, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(report_id) DO UPDATE SET
          status = excluded.status,
          payload_json = excluded.payload_json,
          created_at = excluded.created_at`,
      ).run(
        validated.reportId,
        validated.scanId,
        validated.reportSchemaVersion,
        validated.status,
        JSON.stringify(validated),
        validated.createdAt,
      );
    },

    async getInvestigationReport(scanId, schemaVersion) {
      const row = db
        .prepare(
          `SELECT * FROM scan_investigation_reports
           WHERE scan_id = ? AND schema_version = ?
           LIMIT 1`,
        )
        .get(scanId, schemaVersion) as InvestigationReportRow | undefined;
      if (row === undefined) return null;
      let payload: unknown;
      try {
        payload = JSON.parse(row.payload_json);
      } catch {
        throw new Error(`Stored investigation report "${row.report_id}" is not valid JSON.`);
      }
      const scanIds = new Set<string>([scanId]);
      const previousScanId =
        typeof payload === "object" &&
        payload !== null &&
        "historicalChanges" in payload &&
        typeof payload.historicalChanges === "object" &&
        payload.historicalChanges !== null &&
        "previousScanId" in payload.historicalChanges &&
        typeof payload.historicalChanges.previousScanId === "string"
          ? payload.historicalChanges.previousScanId
          : null;
      if (previousScanId !== null) {
        scanIds.add(previousScanId);
      }
      const installations = loadInstallationsForScans(scanIds);
      const currentInstallations = [...loadInstallationMap(scanId).values()];
      return parseInvestigationReport(
        normalizeStoredInvestigationReport(payload, installations, currentInstallations),
      );
    },

    async appendScanEvents(scanId, events: readonly ScanEventInput[]) {
      if (events.length === 0) {
        return;
      }
      // seq = MAX(seq) + 1 per scan, computed inside the same statement so
      // two appends can never claim the same sequence number.
      const insert = db.prepare(
        `INSERT INTO scan_events (scan_id, seq, kind, text, created_at)
         SELECT ?, COALESCE(MAX(seq), 0) + 1, ?, ?, ? FROM scan_events WHERE scan_id = ?`,
      );
      runInTransaction(db, () => {
        for (const event of events) {
          const validated = scanEventInputSchema.parse(event);
          insert.run(scanId, validated.kind, validated.text, validated.createdAt, scanId);
        }
      });
    },

    async listScanEvents(scanId, { afterSeq, limit }) {
      const rows = db
        .prepare(
          `SELECT * FROM scan_events
           WHERE scan_id = ? AND seq > ?
           ORDER BY seq ASC
           LIMIT ?`,
        )
        .all(scanId, afterSeq, limit) as unknown as ScanEventRow[];
      return rows.map(rowToScanEvent);
    },
  };
}
