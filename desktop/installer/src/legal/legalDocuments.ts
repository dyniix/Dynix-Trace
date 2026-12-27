/**
 * DYNIX TRACE — Structured Legal Document Registry & Production-Readiness Metadata
 *
 * IMPORTANT ACCURACY & DRAFT DISCLOSURE:
 * - This registry supports the DYNIX TRACE Setup wizard (application v1.0.0).
 * - DYNIX TRACE Setup performs a real, user-confirmed per-user Windows install
 *   (application files, chosen shortcuts, and an HKCU uninstall entry). The
 *   standalone browser preview performs no installation or system changes.
 * - No legal entity, physical address, registration number, contact email, support URL,
 *   or governing jurisdiction has been invented. Owner-supplied fields use explicit
 *   bracketed placeholders such as [LEGAL ENTITY NAME] and [JURISDICTION].
 * - These draft documents have NOT been reviewed by legal counsel and must be reviewed and
 *   finalized by a qualified lawyer before public distribution.
 */

export type LegalDocumentId =
  | 'terms-and-conditions'
  | 'privacy-policy'
  | 'software-license'
  | 'disclaimer'
  | 'acceptable-use'
  | 'ai-processing-disclosure'
  | 'scanning-limitations'
  | 'data-collection-storage'
  | 'security-permission-disclosure'
  | 'third-party-notices'
  | 'updates-versioning'
  | 'uninstallation-deletion'
  | 'warranty-disclaimer'
  | 'limitation-of-liability'
  | 'contact-legal-notices';

export type LegalAcknowledgementRequirement =
  | 'required_terms_license'
  | 'required_privacy'
  | 'optional_ai'
  | 'informational';

export interface LegalDocumentSection {
  id: string;
  heading: string;
  paragraphs: readonly string[];
  bullets?: readonly string[];
}

export interface DataCategoryDisclosure {
  id: string;
  category: string;
  collectedStatus: string;
  purpose: string;
  localStorageStatus: string;
  externalTransmissionStatus: string;
  retentionPolicy: string;
  userDeletionControl: string;
  thirdPartyProcessing: string;
}

export interface VerifiedThirdPartyPackage {
  name: string;
  versionSpec: string;
  dependencyScope: 'runtime' | 'development';
  verifiedLicenseStatus: string;
  usageInPrototype: string;
}

export interface LegalDocument {
  id: LegalDocumentId;
  shortTitle: string;
  title: string;
  version: string;
  effectiveDate: string;
  lastUpdatedDate: string;
  acknowledgementRequirement: LegalAcknowledgementRequirement;
  requiresCounselReview: boolean;
  summary: string;
  sections: readonly LegalDocumentSection[];
  relatedDocuments: readonly LegalDocumentId[];
}

export interface ProductionReadinessItem {
  id: number;
  title: string;
  status: 'Action Required Before Release' | 'Prototype Verified (Frontend Only)';
  description: string;
  ownerPlaceholderOrDependency: string;
}

export const APPLICATION_VERSION = '1.0.0';
/** Legacy export retained for components that used the prototype name. */
export const APPLICATION_PROTOTYPE_VERSION = APPLICATION_VERSION;
export const LEGAL_DOCUMENT_SUITE_VERSION = '1.0.0-draft';

export const OWNER_PLACEHOLDERS: readonly {
  token: string;
  description: string;
  requiredBeforeRelease: boolean;
}[] = [
  {
    token: '[LEGAL ENTITY NAME]',
    description: 'Full legal name of the software publisher, company, or individual owner.',
    requiredBeforeRelease: true,
  },
  {
    token: '[CONTACT EMAIL]',
    description: 'Designated email address for legal notices, privacy inquiries, and support.',
    requiredBeforeRelease: true,
  },
  {
    token: '[OFFICIAL WEBSITE]',
    description: 'Official domain or documentation URL for DYNIX TRACE.',
    requiredBeforeRelease: true,
  },
  {
    token: '[PHYSICAL / MAILING ADDRESS]',
    description: 'Registered mailing address for formal legal correspondence.',
    requiredBeforeRelease: true,
  },
  {
    token: '[JURISDICTION]',
    description: 'Governing law jurisdiction and venue for dispute resolution.',
    requiredBeforeRelease: true,
  },
  {
    token: '[DOCUMENT EFFECTIVE DATE]',
    description: 'Publication and effective date of the finalized legal agreement suite.',
    requiredBeforeRelease: true,
  },
  {
    token: '[SELECTED LICENSE MODEL]',
    description: 'Confirmed licensing model (e.g., Proprietary End-User License or designated Open-Source License).',
    requiredBeforeRelease: true,
  },
  {
    token: '[CONFIGURED AI PROVIDER & MODEL]',
    description: 'Specific remote AI provider and model identifier if optional AI analysis is enabled in production.',
    requiredBeforeRelease: true,
  },
  {
    token: '[DATA RETENTION SCHEDULE]',
    description: 'Verified local and remote retention schedule once storage backends are finalized.',
    requiredBeforeRelease: true,
  },
];

/**
 * Individual Privacy Policy disclosures for all 12 required data categories.
 * Every claim reflects the installed desktop build behavior and separately flags
 * configuration-dependent behavior that requires owner/legal finalization.
 */
export const PRIVACY_DATA_CATEGORIES: readonly DataCategoryDisclosure[] = [
  {
    id: 'running-process-metadata',
    category: '1. Running Process Metadata',
    collectedStatus:
      'Collected only during user-initiated scans in the installed scanner, subject to Windows permissions; not collected by Setup. Process metadata is read from running processes visible to the current user.',
    purpose:
      'To list visible active processes and associated process metadata relevant to a user-initiated PC investigation.',
    localStorageStatus:
      'Held in memory during a scan and recorded in local scan history when a scan is saved under %APPDATA%\\DYNIX TRACE\\data.',
    externalTransmissionStatus:
      'Remains local unless you configure a provider and explicitly request optional AI-assisted analysis or another explicit export.',
    retentionPolicy:
      'Retained in the local SQLite database under %APPDATA%\\DYNIX TRACE\\data until deleted; final retention schedule to be documented in [DATA RETENTION SCHEDULE].',
    userDeletionControl:
      'Local scan history can be cleared in the app or removed by uninstalling with the "Also delete local DYNIX TRACE data" option selected.',
    thirdPartyProcessing:
      'None in local-only mode. If optional AI analysis is enabled, process summaries included in an AI prompt may be processed by [CONFIGURED AI PROVIDER & MODEL].',
  },
  {
    id: 'executable-file-paths',
    category: '2. Executable File Paths & Installation Path Input',
    collectedStatus:
      'Setup writes the confirmed installation path into the installation folder layout and per-user uninstall entry. The installed scanner reads executable file paths during a user-initiated scan.',
    purpose:
      'The installation path determines where application files are installed. Scanner file paths identify which files were inspected during a scan.',
    localStorageStatus:
      'Setup holds path input in window memory until installation. After installation, the path is recorded in the installation folder and HKCU uninstall entry; scan paths are stored in local scan history when saved.',
    externalTransmissionStatus:
      'Not transmitted by Setup. During optional AI analysis, file paths may be sent to [CONFIGURED AI PROVIDER & MODEL] only when you explicitly request it.',
    retentionPolicy:
      'Setup keeps path preferences only in memory while setup runs. Installed app scan records persist in %APPDATA%\\DYNIX TRACE\\data until deleted; see [DATA RETENTION SCHEDULE].',
    userDeletionControl:
      'You can change the installation folder by running Setup again. Local scan history can be cleared in the app or by uninstalling with local data deletion selected.',
    thirdPartyProcessing:
      'None during Setup. Conditional on optional AI analysis in the installed app.',
  },
  {
    id: 'sha256-hashes',
    category: '3. SHA-256 Hashes',
    collectedStatus:
      'Computed locally by the installed scanner for inspected files during user-initiated scans; not collected by Setup.',
    purpose:
      'To compute cryptographic file digests for file-integrity verification and comparison against known reference hashes.',
    localStorageStatus:
      'Stored in local scan records when a scan is saved under %APPDATA%\\DYNIX TRACE\\data.',
    externalTransmissionStatus:
      'May be included only in optional AI analysis requests if you explicitly enable and invoke them.',
    retentionPolicy:
      'Held with local scan records until deleted; see [DATA RETENTION SCHEDULE].',
    userDeletionControl:
      'Clearable via local scan history deletion or uninstall with local data deletion selected.',
    thirdPartyProcessing:
      'None in local mode; processed by [CONFIGURED AI PROVIDER & MODEL] only if optional AI analysis is enabled and invoked.',
  },
  {
    id: 'digital-signature-status',
    category: '4. Digital-Signature Status',
    collectedStatus:
      'Read by the installed scanner from accessible binaries when supported signature metadata is available; not collected by Setup.',
    purpose:
      'To indicate whether inspected files carry verifiable Authenticode or publisher digital signatures.',
    localStorageStatus:
      'Stored in local scan findings when a scan is saved.',
    externalTransmissionStatus:
      'Remains local unless explicitly included in an optional AI-assisted analysis request.',
    retentionPolicy:
      'Held with local scan records until deleted; see [DATA RETENTION SCHEDULE].',
    userDeletionControl:
      'Clearable via local scan history deletion or uninstall with local data deletion selected.',
    thirdPartyProcessing:
      'None unless optional AI processing is enabled by the user.',
  },
  {
    id: 'emulator-related-metadata',
    category: '5. Emulator-Related Metadata',
    collectedStatus:
      'Read by the installed scanner for supported BlueStacks 5, BlueStacks 4, MSI App Player 5 and MSI App Player 4 environments when relevant; not collected by Setup.',
    purpose:
      'To inspect emulator configuration metadata and instance paths relevant to supported emulator-based game investigations.',
    localStorageStatus:
      'Stored locally as part of saved scan findings.',
    externalTransmissionStatus:
      'Remains local unless explicitly included in an optional AI analysis request.',
    retentionPolicy:
      'Held with local scan records until deleted; see [DATA RETENTION SCHEDULE].',
    userDeletionControl:
      'Clearable via local scan history deletion or uninstall with local data deletion selected.',
    thirdPartyProcessing:
      'None in local-only mode; conditional on optional AI analysis.',
  },
  {
    id: 'scan-timestamps',
    category: '6. Scan Timestamps & Consent Timestamps',
    collectedStatus:
      'In Setup, an ISO-8601 timestamp is recorded in transient window memory when required consent boxes are selected, and installation time is written to the installation marker. The installed scanner records scan timestamps for saved scans.',
    purpose:
      'To record when legal acknowledgements were accepted during this setup session and when scans were executed.',
    localStorageStatus:
      'Consent timestamp stays in volatile window memory and is not written to disk or browser storage. Installation and scan timestamps are stored locally in the installation folder and %APPDATA%\\DYNIX TRACE\\data.',
    externalTransmissionStatus:
      'Not transmitted externally by Setup.',
    retentionPolicy:
      'Setup consent memory is discarded when the setup window closes. Scan timestamps persist with local scan history until deleted.',
    userDeletionControl:
      'Unchecking consent or closing Setup clears the in-memory consent timestamp. Local scan records can be deleted in the app or via uninstall data deletion.',
    thirdPartyProcessing:
      'None.',
  },
  {
    id: 'game-profile-selections',
    category: '7. Game Profile Selections',
    collectedStatus:
      'Selected by the user in the installed scanner to scope a scan; not collected by Setup.',
    purpose:
      'To determine which inspection rules and relevant directories or emulator instances apply to a user-initiated scan.',
    localStorageStatus:
      'Saved with local preferences and scan records if saved.',
    externalTransmissionStatus:
      'Remains local unless included in an optional AI analysis request you explicitly request.',
    retentionPolicy:
      'Held with local scan records until deleted; see [DATA RETENTION SCHEDULE].',
    userDeletionControl:
      'Can be changed in the app; local records can be cleared.',
    thirdPartyProcessing:
      'None in local mode; conditional on optional AI analysis in production.',
  },
  {
    id: 'detection-findings',
    category: '8. Detection Findings',
    collectedStatus:
      'Generated by the installed deterministic scanner from accessible evidence; not generated by Setup.',
    purpose:
      'To present technical observations, indicators, and anomalies identified during a read-only inspection.',
    localStorageStatus:
      'Stored in local scan history when a scan is saved.',
    externalTransmissionStatus:
      'Remains local unless findings summaries are included in optional AI analysis that you explicitly request.',
    retentionPolicy:
      'Held with local scan records until deleted; see [DATA RETENTION SCHEDULE].',
    userDeletionControl:
      'Clearable via local scan history deletion or uninstall with local data deletion selected.',
    thirdPartyProcessing:
      'Processed by [CONFIGURED AI PROVIDER & MODEL] only if you enable and request AI-assisted analysis.',
  },
  {
    id: 'scan-history',
    category: '9. Scan History',
    collectedStatus:
      'Stored locally by the installed app when scans are saved ("Local Scan History"); Setup does not store scan history.',
    purpose:
      'To allow users to review prior scan records and compare historical investigation results on their workstation.',
    localStorageStatus:
      'Stored in a local SQLite database at %APPDATA%\\DYNIX TRACE\\data\\dynix-trace.sqlite on this Windows account.',
    externalTransmissionStatus:
      'Remains local unless you explicitly export a report or request optional AI analysis.',
    retentionPolicy:
      'Retained locally until you clear records; final retention schedule to be documented in [DATA RETENTION SCHEDULE].',
    userDeletionControl:
      'Local data can be cleared in the app or by running uninstall with "Also delete local DYNIX TRACE data" selected.',
    thirdPartyProcessing:
      'None in local-only operation.',
  },
  {
    id: 'application-diagnostic-logs',
    category: '10. Application Diagnostic Logs',
    collectedStatus:
      'The installed app writes local backend diagnostic output to %APPDATA%\\DYNIX TRACE\\logs\\backend.log (rotated at about 2 MB). Setup does not write telemetry logs, and no telemetry or crash-reporting service is connected.',
    purpose:
      'To troubleshoot application startup, permission failures, or scan execution faults on the local machine.',
    localStorageStatus:
      'Local log file: %APPDATA%\\DYNIX TRACE\\logs\\backend.log.',
    externalTransmissionStatus:
      'No telemetry or crash reporting service is connected in this codebase.',
    retentionPolicy:
      'Rotated locally to backend.log.1 at about 2 MB. Final retention schedule in [DATA RETENTION SCHEDULE].',
    userDeletionControl:
      'Removed when uninstalling with "Also delete local DYNIX TRACE data" selected, or manually from the logs folder.',
    thirdPartyProcessing:
      'None verified in the current codebase.',
  },
  {
    id: 'ai-requests-and-responses',
    category: '11. AI Requests and Responses (If AI Is Enabled)',
    collectedStatus:
      'Setup makes no AI calls and bundles no API keys. The installed app only sends AI requests when the user configures a provider and API key server-side and explicitly requests AI-assisted analysis.',
    purpose:
      'When optional AI analysis is configured and requested, selected scan evidence is sent to the user-configured AI model to generate supplementary explanations.',
    localStorageStatus:
      'AI provider configuration is stored server-side in %APPDATA%\\DYNIX TRACE\\data\\ai-config.json on the user\'s machine; responses are not cached separately unless saved with scan records.',
    externalTransmissionStatus:
      'When optional AI-assisted analysis is enabled and requested by the user, selected scan evidence is transmitted over the network to the provider configured by the user ([CONFIGURED AI PROVIDER & MODEL]).',
    retentionPolicy:
      'Local AI configuration remains until changed or removed; external processing is subject to the provider\'s data retention terms ([DATA RETENTION SCHEDULE]).',
    userDeletionControl:
      'AI analysis can be left disabled; local data including ai-config.json is removed by uninstalling with local data deletion selected. Once transmitted to an external provider, deletion is subject to that provider\'s policies.',
    thirdPartyProcessing:
      'Processed by [CONFIGURED AI PROVIDER & MODEL] only when optional AI analysis is enabled and used.',
  },
  {
    id: 'network-requests-external-providers',
    category: '12. Network Requests and External Service Providers',
    collectedStatus:
      'The desktop app host serves the built frontend from an ephemeral loopback 127.0.0.1 server and runs the Fastify backend on another loopback 127.0.0.1 port. Authentication and scanner API calls stay on loopback. No analytics or tracking pixels are included. Outbound requests occur only for optional AI analysis you configure or OAuth sign-in providers you use if configured.',
    purpose:
      'To deliver the local application interface and backend API, and, only when configured and requested, optional AI analysis or OAuth sign-in.',
    localStorageStatus:
      'The local backend issues an HttpOnly session cookie for the loopback origin; scan data remains in local files.',
    externalTransmissionStatus:
      'No external provider is contacted by default. If you configure AI or OAuth, requests are sent only to the provider you configured.',
    retentionPolicy:
      'Local application data follows [DATA RETENTION SCHEDULE]; external providers follow their own policies.',
    userDeletionControl:
      'You can log out to clear the session cookie, and remove local data by uninstalling with local data deletion selected.',
    thirdPartyProcessing:
      'Only providers you explicitly configure (for example [CONFIGURED AI PROVIDER & MODEL] for AI analysis, or OAuth identity providers if enabled).',
  },
];

/**
 * Package metadata inspected from the installer UI package.json.
 * License names are NOT invented; only package identities and version specifications
 * present in package.json are listed, with an explicit requirement to run a full
 * license-compliance inventory before release.
 */
export const VERIFIED_THIRD_PARTY_PACKAGES: readonly VerifiedThirdPartyPackage[] = [
  {
    name: 'react',
    versionSpec: '^19.0.1',
    dependencyScope: 'runtime',
    verifiedLicenseStatus: 'Listed in package.json — verify upstream package LICENSE file in node_modules before release',
    usageInPrototype: 'Core UI component rendering and state management.',
  },
  {
    name: 'react-dom',
    versionSpec: '^19.0.1',
    dependencyScope: 'runtime',
    verifiedLicenseStatus: 'Listed in package.json — verify upstream package LICENSE file in node_modules before release',
    usageInPrototype: 'DOM mounting and event system for the setup wizard.',
  },
  {
    name: 'lucide-react',
    versionSpec: '^0.546.0',
    dependencyScope: 'runtime',
    verifiedLicenseStatus: 'Listed in package.json — verify upstream package LICENSE file in node_modules before release',
    usageInPrototype: 'Vector UI icons across installer screens and dialogs.',
  },
  {
    name: 'tailwindcss',
    versionSpec: '^4.3.3',
    dependencyScope: 'development',
    verifiedLicenseStatus: 'Listed in package.json — verify upstream package LICENSE file in node_modules before release',
    usageInPrototype: 'Utility CSS styling and layout system.',
  },
  {
    name: '@tailwindcss/vite',
    versionSpec: '^4.3.3',
    dependencyScope: 'runtime',
    verifiedLicenseStatus: 'Listed in package.json — verify upstream package LICENSE file in node_modules before release',
    usageInPrototype: 'Vite plugin for Tailwind CSS compilation.',
  },
  {
    name: '@google/genai',
    versionSpec: '^2.4.0',
    dependencyScope: 'runtime',
    verifiedLicenseStatus: 'Listed in package.json (currently unused in src/) — verify upstream license and usage before release',
    usageInPrototype: 'Present in package.json manifest; not imported or invoked in current installer code.',
  },
  {
    name: 'motion',
    versionSpec: '^12.23.24',
    dependencyScope: 'runtime',
    verifiedLicenseStatus: 'Listed in package.json (currently unused in src/) — verify upstream license before release',
    usageInPrototype: 'Present in package.json manifest; animations currently use native CSS keyframes.',
  },
  {
    name: 'express',
    versionSpec: '^4.21.2',
    dependencyScope: 'runtime',
    verifiedLicenseStatus: 'Listed in package.json (currently unused in src/) — verify upstream license before release',
    usageInPrototype: 'Present in package.json manifest; not part of the packaged Setup interface.',
  },
  {
    name: 'dotenv',
    versionSpec: '^17.2.3',
    dependencyScope: 'runtime',
    verifiedLicenseStatus: 'Listed in package.json — verify upstream license before release',
    usageInPrototype: 'Present in package.json manifest for environment configuration.',
  },
  {
    name: 'vite',
    versionSpec: '^8.3.0',
    dependencyScope: 'runtime',
    verifiedLicenseStatus: 'Listed in package.json — verify upstream license before release',
    usageInPrototype: 'Frontend development server and production bundler.',
  },
  {
    name: '@vitejs/plugin-react',
    versionSpec: '^6.1.1',
    dependencyScope: 'runtime',
    verifiedLicenseStatus: 'Listed in package.json — verify upstream license before release',
    usageInPrototype: 'React plugin for Vite builds.',
  },
  {
    name: 'typescript',
    versionSpec: '^7.0.2',
    dependencyScope: 'development',
    verifiedLicenseStatus: 'Listed in package.json — verify upstream license before release',
    usageInPrototype: 'Static type checking (tsc --noEmit).',
  },
];

/**
 * 10-Point Production-Readiness & Legal Verification Checklist (Section 8)
 */
export const PRODUCTION_READINESS_CHECKLIST: readonly ProductionReadinessItem[] = [
  {
    id: 1,
    title: 'Confirm Software Ownership and Licensing Model',
    status: 'Action Required Before Release',
    description:
      'Replace [LEGAL ENTITY NAME] and [SELECTED LICENSE MODEL] with the confirmed copyright holder and chosen license (proprietary EULA or designated open-source license).',
    ownerPlaceholderOrDependency: '[LEGAL ENTITY NAME], [SELECTED LICENSE MODEL]',
  },
  {
    id: 2,
    title: 'Confirm Legal Entity and Contact Information',
    status: 'Action Required Before Release',
    description:
      'Provide a verified legal entity name, registered mailing address, official website, and monitored contact email for legal and privacy inquiries.',
    ownerPlaceholderOrDependency: '[LEGAL ENTITY NAME], [CONTACT EMAIL], [OFFICIAL WEBSITE], [PHYSICAL / MAILING ADDRESS]',
  },
  {
    id: 3,
    title: 'Verify Actual Data Collection in Desktop Scanner',
    status: 'Action Required Before Release',
    description:
      'Audit the native Windows scanner implementation against the 12 data categories in the Privacy Policy to confirm exact fields collected during process, file, signature, and emulator inspection.',
    ownerPlaceholderOrDependency: 'Native Windows Scanner Adapter (NativeInstallerAdapter)',
  },
  {
    id: 4,
    title: 'Verify Local and Remote Storage Behavior',
    status: 'Action Required Before Release',
    description:
      'Confirm where local scan history, preferences, and consent records are stored on disk, whether any remote backend is used, and how records are protected.',
    ownerPlaceholderOrDependency: '[DATA RETENTION SCHEDULE], Local Storage Path Specification',
  },
  {
    id: 5,
    title: 'Verify AI-Provider Data Handling & Configuration',
    status: 'Action Required Before Release',
    description:
      'Confirm whether @google/genai or another provider is active in production, exactly which scan fields are included in prompts, and confirm that deterministic scanning works with AI disabled.',
    ownerPlaceholderOrDependency: '[CONFIGURED AI PROVIDER & MODEL]',
  },
  {
    id: 6,
    title: 'Verify Retention and Deletion Functionality',
    status: 'Action Required Before Release',
    description:
      'Verify that users can delete local scan history, cached logs, and preferences, and confirm what files the Windows uninstaller removes versus leaves behind.',
    ownerPlaceholderOrDependency: '[DATA RETENTION SCHEDULE], Uninstaller Manifest',
  },
  {
    id: 7,
    title: 'Generate & Verify Complete Third-Party License Inventory',
    status: 'Action Required Before Release',
    description:
      'Extract exact SPDX license identifiers and copyright notices from node_modules and any native Rust/C++/Win32 redistributables prior to shipping binaries.',
    ownerPlaceholderOrDependency: 'package.json & Native Wrapper Dependencies',
  },
  {
    id: 8,
    title: 'Select Applicable Governing Law and Jurisdiction',
    status: 'Action Required Before Release',
    description:
      'Replace [JURISDICTION] with the governing law, courts, and venue applicable to the publisher and target distribution regions.',
    ownerPlaceholderOrDependency: '[JURISDICTION]',
  },
  {
    id: 9,
    title: 'Review Warranty and Limitation of Liability Provisions',
    status: 'Action Required Before Release',
    description:
      'Have legal counsel review the Warranty Disclaimer and Limitation of Liability clauses for enforceability under mandatory consumer protection laws in [JURISDICTION].',
    ownerPlaceholderOrDependency: '[JURISDICTION], Legal Counsel Review',
  },
  {
    id: 10,
    title: 'Obtain Qualified Legal Review Before Public Release',
    status: 'Action Required Before Release',
    description:
      'Have a qualified attorney review all 15 legal documents, consent wording, and privacy disclosures before distributing DYNIX TRACE to end users.',
    ownerPlaceholderOrDependency: '[DOCUMENT EFFECTIVE DATE], Qualified Legal Counsel',
  },
];

/**
 * Complete Registry of all 15 Legal Documents required by Sections 1, 2, and 3.
 * Ordered with the 7 core navigation documents from Section 3 first, followed by
 * the remaining 8 specialized legal disclosures from Section 1.
 */
export const LEGAL_DOCUMENTS: readonly LegalDocument[] = [
  // 1. TERMS AND CONDITIONS
  {
    id: 'terms-and-conditions',
    shortTitle: 'Terms & Conditions',
    title: 'Terms and Conditions',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'required_terms_license',
    requiresCounselReview: true,
    summary:
      'Governs your access to and use of DYNIX TRACE, including authorization requirements, permitted use, result interpretation, and legal limitations.',
    relatedDocuments: [
      'software-license',
      'privacy-policy',
      'acceptable-use',
      'disclaimer',
      'warranty-disclaimer',
      'limitation-of-liability',
    ],
    sections: [
      {
        id: 'tc-purpose',
        heading: '1. Purpose and Scope of the Software',
        paragraphs: [
          'These Terms and Conditions ("Terms") govern the installation, evaluation, and use of DYNIX TRACE ("Software"), provided by [LEGAL ENTITY NAME] ("Provider"). DYNIX TRACE is designed as a Windows PC diagnostic and investigation utility intended to help authorized users review visible running processes, file integrity hashes, digital signatures, supported emulator metadata, and selected Windows security metadata in a read-only manner.',
          'CURRENT RELEASE NOTICE: This build (version 1.0.0) includes the DYNIX TRACE Setup desktop application, which installs the application to the folder you choose and creates only the shortcuts and per-user uninstall entry you confirm. When this wizard is opened as a standalone browser preview, it simulates setup in memory without modifying Windows.',
        ],
      },
      {
        id: 'tc-authorization',
        heading: '2. Eligibility and Authority to Inspect Systems',
        paragraphs: [
          'You may install and use DYNIX TRACE only on computers, operating-system environments, files, and emulator instances that you own or for which you hold explicit, lawful authorization to inspect.',
          'Accepting these Terms during setup does NOT grant you or the Software legal authority or technical permission to access any computer system, user account, or file that you do not own or lack independent legal authority to examine. Where applicable law or organizational policy requires informed consent from a device owner or user prior to inspection, you are solely responsible for obtaining and documenting that consent.',
        ],
      },
      {
        id: 'tc-license-use',
        heading: '3. License to Use and Permitted vs. Prohibited Activities',
        paragraphs: [
          'Subject to your compliance with these Terms and the accompanying Software License Agreement, [LEGAL ENTITY NAME] grants you a limited, revocable, non-exclusive license to use the Software under [SELECTED LICENSE MODEL].',
          'You agree to use the Software strictly in accordance with the Acceptable Use Policy and applicable law. You must not use DYNIX TRACE to conduct unauthorized surveillance, bypass operating-system security boundaries, modify or damage inspected files, or misrepresent diagnostic observations as conclusive proof of wrongdoing.',
        ],
      },
      {
        id: 'tc-accuracy',
        heading: '4. User Responsibilities & Interpretation of Scan Results',
        paragraphs: [
          'DYNIX TRACE reports technical observations based on accessible evidence at the time of a scan. Scan outputs—and any optional AI-generated explanations—are informational aids only. They may contain false positives or false negatives and must be independently verified by a qualified human reviewer before any administrative, competitive, or disciplinary action is taken.',
        ],
      },
      {
        id: 'tc-updates-termination',
        heading: '5. Updates, Changes, and Suspension or Termination',
        paragraphs: [
          '[LEGAL ENTITY NAME] may update detection rules, software features, or these Terms from time to time as described in the Updates and Versioning Policy. Material changes to these Terms will be accompanied by an updated version identifier and effective date, and may require renewed acknowledgement where supported by the application architecture.',
          'Your right to use the Software terminates automatically if you materially breach these Terms or the Acceptable Use Policy. Upon termination, you must cease using the Software and remove installed copies in accordance with the Uninstallation and Data Deletion Information.',
        ],
      },
      {
        id: 'tc-ip-thirdparty',
        heading: '6. Intellectual Property and Third-Party Components',
        paragraphs: [
          'Except for third-party open-source or licensed components identified in the Third-Party Software Notices, all rights, title, and interest in DYNIX TRACE belong to [LEGAL ENTITY NAME] or its licensors, subject to [SELECTED LICENSE MODEL]. Product names referenced in compatibility disclosures (such as Microsoft Windows, BlueStacks, or MSI App Player) are trademarks of their respective owners; [LEGAL ENTITY NAME] claims no affiliation with or endorsement by those vendors.',
        ],
      },
      {
        id: 'tc-warranty-liability-law',
        heading: '7. Warranties, Liability, Governing Law & Contact [COUNSEL REVIEW REQUIRED]',
        paragraphs: [
          'The Software is provided subject to the Warranty Disclaimer and Limitation of Liability sections of this legal suite, to the maximum extent permitted by applicable law.',
          'These Terms are governed by the laws of [JURISDICTION], without regard to conflict-of-law principles, subject to any mandatory consumer protections in your place of residence. Questions or legal notices should be directed to [LEGAL ENTITY NAME] at [CONTACT EMAIL] or via [OFFICIAL WEBSITE].',
        ],
      },
    ],
  },

  // 2. PRIVACY POLICY
  {
    id: 'privacy-policy',
    shortTitle: 'Privacy Policy',
    title: 'Privacy Policy',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'required_privacy',
    requiresCounselReview: true,
    summary:
      'Explains in plain language how DYNIX TRACE handles process metadata, paths, hashes, signatures, emulator data, scan history, logs, and optional AI requests.',
    relatedDocuments: [
      'data-collection-storage',
      'ai-processing-disclosure',
      'security-permission-disclosure',
      'uninstallation-deletion',
      'contact-legal-notices',
    ],
    sections: [
      {
        id: 'pp-overview',
        heading: '1. Plain-Language Overview & Codebase Verification Status',
        paragraphs: [
          'This Privacy Policy explains how DYNIX TRACE ("[LEGAL ENTITY NAME]") handles information across the DYNIX TRACE Setup wizard (v1.0.0), the installed desktop application, and the local backend that runs on 127.0.0.1.',
          'VERIFIED CURRENT IMPLEMENTATION: The desktop app serves its interface from a loopback static server and runs its Fastify backend on a loopback port. Setup writes only the chosen installation folder, selected shortcuts, and the per-user HKCU uninstall entry; its preferences are held in transient window memory. Local scan history, AI configuration, and logs stay under %APPDATA%\\DYNIX TRACE on this Windows account. Outbound network requests occur only when you configure or request optional AI analysis or OAuth sign-in. Statements about final retention schedules and provider terms remain configuration-dependent and must be finalized before public release.',
        ],
      },
      {
        id: 'pp-categories-summary',
        heading: '2. Category-by-Category Data Handling Disclosures',
        paragraphs: [
          'Each of the twelve (12) required data categories—Running Process Metadata, Executable File Paths, SHA-256 Hashes, Digital-Signature Status, Emulator-Related Metadata, Scan Timestamps, Game Profile Selections, Detection Findings, Scan History, Application Diagnostic Logs, AI Requests and Responses, and Network Requests—is documented individually in the structured table below with its collection status, purpose, local storage, external transmission, retention, deletion controls, and third-party processing status.',
        ],
      },
      {
        id: 'pp-local-vs-remote',
        heading: '3. Local Storage vs. External Transmission',
        paragraphs: [
          'We do not claim that all data stays local under all configurations. In deterministic local-only scanning mode, planned scan findings are designed to remain in designated local storage on the inspected PC. However, if a user or deployment enables optional AI-assisted analysis, or if update/verification services are enabled in a production build, disclosed scan evidence will be transmitted over the network to [CONFIGURED AI PROVIDER & MODEL] or the configured service endpoint.',
          'We do not invent encryption standards, security certifications, or automatic deletion guarantees. Until the production storage engine and native uninstaller are finalized and audited, local data storage should be treated as standard unencrypted application data protected only by your Windows user-account permissions.',
        ],
      },
      {
        id: 'pp-rights-contact',
        heading: '4. User Control, Deletion, and Privacy Inquiries',
        paragraphs: [
          'You may decline optional AI-assisted analysis during setup without losing access to core deterministic setup flows. For questions regarding data handling or to exercise applicable privacy rights, contact [LEGAL ENTITY NAME] at [CONTACT EMAIL].',
        ],
      },
    ],
  },

  // 3. SOFTWARE LICENSE AGREEMENT
  {
    id: 'software-license',
    shortTitle: 'Software License',
    title: 'Software License Agreement',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'required_terms_license',
    requiresCounselReview: true,
    summary:
      'Defines the scope of the license granted to use DYNIX TRACE, redistribution and reverse-engineering rules, ownership, and termination conditions.',
    relatedDocuments: [
      'terms-and-conditions',
      'third-party-notices',
      'warranty-disclaimer',
      'limitation-of-liability',
    ],
    sections: [
      {
        id: 'sla-model',
        heading: '1. Licensing Model Placeholder & Ownership [OWNER INPUT REQUIRED]',
        paragraphs: [
          'DYNIX TRACE is licensed, not sold, by [LEGAL ENTITY NAME] under the following selected licensing model: [SELECTED LICENSE MODEL] (for example, a proprietary End-User License Agreement or a specified open-source license confirmed by the project owner).',
          'Because the project repository does not currently contain a root LICENSE file confirming whether DYNIX TRACE is proprietary or open-source, this agreement uses editable placeholders that the project owner must finalize prior to distribution.',
        ],
      },
      {
        id: 'sla-grant',
        heading: '2. Scope of License and Rights Granted',
        paragraphs: [
          'Subject to your acceptance of and compliance with this Agreement and the Terms and Conditions, [LEGAL ENTITY NAME] grants you a personal, non-exclusive, non-transferable, revocable license to install and run DYNIX TRACE on Windows workstations that you own or are authorized to administer solely for lawful diagnostic and investigation purposes.',
        ],
      },
      {
        id: 'sla-restrictions',
        heading: '3. Restrictions on Redistribution and Reverse Engineering',
        paragraphs: [
          'Unless expressly permitted by [SELECTED LICENSE MODEL], by an applicable open-source license governing a specific component, or by mandatory applicable law:',
        ],
        bullets: [
          'You may not sell, sublicense, rent, lease, or commercially redistribute DYNIX TRACE as a standalone commercial product without prior written authorization from [LEGAL ENTITY NAME].',
          'You may not remove, alter, or obscure any copyright, trademark, disclaimer, or attribution notices included in the Software.',
          'Where [SELECTED LICENSE MODEL] is proprietary, you may not decompile, disassemble, or reverse engineer the compiled Software binary except to the extent such restriction is expressly prohibited by applicable law for interoperability or security testing.',
        ],
      },
      {
        id: 'sla-thirdparty-termination',
        heading: '4. Third-Party Components, Termination & Liability',
        paragraphs: [
          'Third-party libraries included with or referenced by the Software remain subject to their respective upstream licenses as disclosed in the Third-Party Software Notices.',
          'This license remains in effect until terminated. It terminates automatically if you fail to comply with any material term of this Agreement. All Warranty Disclaimer and Limitation of Liability provisions survive termination.',
        ],
      },
    ],
  },

  // 4. DISCLAIMER
  {
    id: 'disclaimer',
    shortTitle: 'Disclaimer',
    title: 'Diagnostic & Investigation Disclaimer',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'informational',
    requiresCounselReview: true,
    summary:
      'Explains false positives, false negatives, unsigned files, modified files, AI explanation limits, and non-endorsement by third parties.',
    relatedDocuments: [
      'scanning-limitations',
      'ai-processing-disclosure',
      'acceptable-use',
      'warranty-disclaimer',
    ],
    sections: [
      {
        id: 'disc-diagnostic',
        heading: '1. Diagnostic Tool Nature — No 100% Detection Guarantee',
        paragraphs: [
          'DYNIX TRACE is an informational diagnostic and investigation utility. Scan results are based strictly on the evidence accessible to the application at the time of inspection and the detection logic implemented in that version.',
          'DYNIX TRACE DOES NOT GUARANTEE 100% DETECTION ACCURACY AND MUST NOT BE REPRESENTED AS A GUARANTEED OR INFALLIBLE ANTI-CHEAT SOLUTION.',
        ],
      },
      {
        id: 'disc-interpretation',
        heading: '2. False Positives, False Negatives, and Evidence Interpretation',
        paragraphs: [
          'Users and reviewers must apply independent technical judgment when interpreting any scan output:',
        ],
        bullets: [
          'False Positives: Legitimate system utilities, developer tools, overlays, accessibility software, or custom configurations may trigger heuristic indicators.',
          'False Negatives & Missing Findings: Some suspicious or unauthorized activity may be concealed, unloaded prior to scanning, or outside the scope of implemented rules. An absence of findings does NOT prove that a system is clean or unmodified.',
          'Unsigned Software: The absence of a digital signature does not automatically mean a file is malicious or unauthorized.',
          'Modified Files: Modified, patched, or non-standard game or emulator files are not automatically conclusive evidence of cheating or misconduct.',
        ],
      },
      {
        id: 'disc-ai-nonendorsement',
        heading: '3. AI Output Limitations & Non-Endorsement',
        paragraphs: [
          'Where optional AI-assisted analysis is used, AI-generated summaries or explanations may be incomplete, hallucinated, or technically incorrect. AI output is never authoritative proof, and users remain solely responsible for reviewing and verifying underlying raw findings.',
          'DYNIX TRACE is an independent project and is not affiliated with, endorsed by, or certified by Microsoft Corporation, BlueStacks (now.gg), Micro-Star INT\'L CO., LTD. (MSI), or any game publisher or anti-cheat vendor unless explicitly substantiated in writing.',
        ],
      },
    ],
  },

  // 5. ACCEPTABLE USE POLICY
  {
    id: 'acceptable-use',
    shortTitle: 'Acceptable Use',
    title: 'Acceptable Use Policy',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'informational',
    requiresCounselReview: true,
    summary:
      'Prohibits unauthorized system access, privacy intrusion, security bypass, file damage, harassment, and misrepresentation of scan or AI results.',
    relatedDocuments: [
      'terms-and-conditions',
      'disclaimer',
      'security-permission-disclosure',
    ],
    sections: [
      {
        id: 'aup-prohibited',
        heading: '1. Prohibited Conduct and Misuse Restrictions',
        paragraphs: [
          'To protect system integrity and individual rights, you agree that you will NOT use DYNIX TRACE to engage in any of the following activities, subject to applicable law:',
        ],
        bullets: [
          'Access or inspect any computer, virtual machine, or user environment without lawful authorization from the system owner or authorized administrator.',
          'Collect, extract, or exfiltrate another person\'s private documents, credentials, communications, or personal information without appropriate legal authorization.',
          'Bypass, exploit, or circumvent Windows operating-system security controls, kernel protections, or access-control lists.',
          'Disable or instruct others to disable Windows Defender, antivirus software, Secure Boot, or operating-system security protections to facilitate scanning.',
          'Modify, corrupt, delete, or damage scanned game files, emulator instances, or operating-system files through unauthorized actions.',
          'Harass, dox, defame, or publicly accuse individuals of cheating or misconduct based solely on unverified scan indicators.',
          'Misrepresent heuristic indicators or AI-generated explanations as conclusive, forensically infallible proof.',
          'Use the Software for any unlawful purpose or in violation of applicable data-protection, computer-misuse, or cybercrime statutes.',
        ],
      },
    ],
  },

  // 6. AI PROCESSING DISCLOSURE
  {
    id: 'ai-processing-disclosure',
    shortTitle: 'AI Processing',
    title: 'AI Processing Disclosure',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'optional_ai',
    requiresCounselReview: true,
    summary:
      'Distinguishes deterministic local scanning from optional AI-assisted analysis, disclosing provider configuration status, transmitted fields, and opt-out controls.',
    relatedDocuments: [
      'privacy-policy',
      'disclaimer',
      'data-collection-storage',
    ],
    sections: [
      {
        id: 'ai-deterministic-vs-optional',
        heading: '1. Deterministic Local Scanning vs. Optional AI-Assisted Analysis',
        paragraphs: [
          'DYNIX TRACE separates core deterministic inspection from optional AI-assisted explanation:',
          'Deterministic Scanning (Core Mode): Evaluates process lists, SHA-256 hashes, digital signatures, and emulator metadata using local rules. Core deterministic operation does not require an AI connection, and AI service failures or opting out of AI processing do not impair basic local scanning.',
          'Optional AI-Assisted Analysis: When enabled by the user, selected scan observations may be formatted into a prompt and sent to an external AI model to generate a human-readable summary.',
        ],
      },
      {
        id: 'ai-codebase-status',
        heading: '2. Current Implementation Inspection & Provider Disclosure [VERIFICATION REQUIRED]',
        paragraphs: [
          'CODEBASE INSPECTION DISCLOSURE: No AI provider or API key is bundled with DYNIX TRACE Setup. The local backend includes optional AI provider support that is configured at runtime in %APPDATA%\\DYNIX TRACE\\data\\ai-config.json on the user\'s machine; when no provider is configured, deterministic scanning is the only mode. The legacy "@google/genai" entry in the installer UI manifest is not imported or called by the wizard.',
          'Before public release, [LEGAL ENTITY NAME] must finalize and disclose [CONFIGURED AI PROVIDER & MODEL], verify that API credentials are handled exclusively server-side (never embedded in client binaries or exposed in UI), and specify the exact subset of scan metadata transmitted in AI requests.',
        ],
      },
      {
        id: 'ai-limitations-control',
        heading: '3. Limitations of Generated Explanations & User Opt-Out Control',
        paragraphs: [
          'External AI providers process submitted prompts on remote servers subject to their own service terms. AI models can misinterpret technical artifacts or produce inaccurate explanations. AI output must never be treated as authoritative evidence.',
          'Enabling AI-assisted analysis is strictly optional. You may leave the AI consent checkbox unchecked during setup and still install and use the application and deterministic local scanning.',
        ],
      },
    ],
  },

  // 7. SCANNING AND DETECTION LIMITATIONS
  {
    id: 'scanning-limitations',
    shortTitle: 'Scanning Limits',
    title: 'Scanning and Detection Limitations',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'informational',
    requiresCounselReview: false,
    summary:
      'Details technical boundaries of process/file inspection, privilege constraints, game/emulator differences, and why a scan is only a point-in-time snapshot.',
    relatedDocuments: [
      'disclaimer',
      'security-permission-disclosure',
      'updates-versioning',
    ],
    sections: [
      {
        id: 'sl-technical-limits',
        heading: '1. Process, File, and Permission Boundaries',
        paragraphs: [
          'User-mode inspection on Microsoft Windows operates within strict operating-system boundaries:',
        ],
        bullets: [
          'Inaccessible Processes & Files: Protected system processes (PPL), kernel-mode drivers, anti-cheat protected processes, and files locked exclusively by other applications or owned by higher-privilege accounts may be unreadable or partially inaccessible.',
          'Administrative Privileges: Certain optional inspection capabilities may require the user to launch the desktop application with standard Windows Administrator elevation (UAC). Without elevation, visibility is restricted to the current user context.',
          'Point-in-Time Snapshot: A scan captures only the state of accessible memory metadata and disk files at the moment the scan runs. Transient processes terminated prior to scanning or external hardware devices may not leave detectable traces.',
        ],
      },
      {
        id: 'sl-game-emulator-variance',
        heading: '2. Game Profiles, Emulators, and Rule Obsolescence',
        paragraphs: [
          'Detection coverage varies significantly depending on the selected game profile and technical environment. Desktop Windows games differ architecturally from mobile games running inside Android emulators from the supported BlueStacks 5/4 and MSI App Player 5/4 major lines (where guest Android filesystems are encapsulated inside virtual disk images).',
          'Routine game patches, emulator updates, or Windows OS updates can change legitimate file hashes and process behaviors overnight, causing existing detection rules to become outdated or produce false alerts until updated.',
        ],
      },
    ],
  },

  // 8. DATA COLLECTION AND STORAGE DISCLOSURE
  {
    id: 'data-collection-storage',
    shortTitle: 'Data & Storage',
    title: 'Data Collection and Storage Disclosure',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'required_privacy',
    requiresCounselReview: true,
    summary:
      'Explains how setup preferences and installed-app local data are stored, and flags retention claims requiring final verification.',
    relatedDocuments: [
      'privacy-policy',
      'uninstallation-deletion',
      'ai-processing-disclosure',
    ],
    sections: [
      {
        id: 'dcs-prototype-storage',
        heading: '1. Verified Setup and Installed-App Storage Behavior',
        paragraphs: [
          'In DYNIX TRACE Setup, your selections-including legal consent checkboxes, permission acknowledgements, and installation preferences-are held in transient React window state and are not written to browser storage or cookies. A consent timestamp exists only in memory while Setup runs. The standalone browser preview writes nothing.',
          'During a real installation, Setup writes application files to the folder you confirm, creates the Desktop/Start Menu/Startup shortcuts you select, and writes the per-user uninstall entry under HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\DYNIX TRACE. The installed application stores its local SQLite database and settings under %APPDATA%\\DYNIX TRACE\\data and local diagnostic logs under %APPDATA%\\DYNIX TRACE\\logs.',
        ],
      },
      {
        id: 'dcs-planned-desktop-storage',
        heading: '2. Retention Schedule & Configuration-Dependent Disclosures',
        paragraphs: [
          'Local scan history persists on this Windows account until you clear it or uninstall with the "Also delete local DYNIX TRACE data" option selected. The database is stored unencrypted in the current build; do not rely on it for secrets.',
          'CONFIGURATION VERIFICATION REQUIRED: Before public distribution, [LEGAL ENTITY NAME] must finalize [DATA RETENTION SCHEDULE], confirm whether additional encryption or caching is added in future releases, and verify handling of configured third-party AI providers.',
        ],
      },
    ],
  },

  // 9. SECURITY AND PERMISSION DISCLOSURE
  {
    id: 'security-permission-disclosure',
    shortTitle: 'Security & Permissions',
    title: 'Security and Permission Disclosure',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'informational',
    requiresCounselReview: false,
    summary:
      'Clarifies the distinction between UI consent checkboxes and actual Windows OS permissions, read-only design principles, and absence of security certifications.',
    relatedDocuments: [
      'privacy-policy',
      'scanning-limitations',
      'acceptable-use',
    ],
    sections: [
      {
        id: 'spd-os-permissions',
        heading: '1. UI Checkboxes vs. Windows Operating-System Permissions',
        paragraphs: [
          'Checking a consent or acknowledgement box inside the DYNIX TRACE setup wizard records your UI acknowledgement within the installer flow; it NEVER automatically grants Windows Administrator privileges, bypasses User Account Control (UAC), or overrides NTFS filesystem permissions.',
          'Actual access to processes, directories, and security metadata in the desktop application is strictly enforced by the Microsoft Windows operating system based on the privilege level under which the user runs the application.',
        ],
      },
      {
        id: 'spd-readonly-certifications',
        heading: '2. Read-Only Inspection Design & No Unverified Certifications',
        paragraphs: [
          'DYNIX TRACE is architected to perform read-only evidence collection without modifying inspected game binaries, altering Windows Defender settings, or installing kernel drivers.',
          '[LEGAL ENTITY NAME] does not claim any third-party security certification (such as ISO 27001, SOC 2, or Microsoft WHQL certification) unless and until such certification has been formally obtained and independently verifiable.',
        ],
      },
    ],
  },

  // 10. THIRD-PARTY SOFTWARE NOTICES
  {
    id: 'third-party-notices',
    shortTitle: 'Third-Party Notices',
    title: 'Third-Party Software Notices',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'informational',
    requiresCounselReview: true,
    summary:
      'Lists third-party dependencies verified directly from package.json and flags the requirement to generate a full license text inventory before release.',
    relatedDocuments: [
      'software-license',
      'terms-and-conditions',
    ],
    sections: [
      {
        id: 'tpn-manifest-audit',
        heading: '1. Verified Dependency Manifest Audit (/package.json)',
        paragraphs: [
          'The table below lists the exact runtime and development dependencies verified from the project\'s /package.json manifest. In accordance with strict legal accuracy requirements, no license names or copyright notices have been fabricated where an explicit license string was not embedded in package.json.',
          'PRE-RELEASE ACTION REQUIRED: Before distributing compiled builds or installer packages, the project owner must run an automated license extractor against node_modules (and any native desktop wrapper dependencies) to bundle the full upstream LICENSE texts and copyright attributions required by each package.',
        ],
      },
    ],
  },

  // 11. UPDATES AND VERSIONING POLICY
  {
    id: 'updates-versioning',
    shortTitle: 'Updates & Versioning',
    title: 'Updates and Versioning Policy',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'informational',
    requiresCounselReview: false,
    summary:
      'Explains how application versions, detection rule updates, and legal document revisions are tracked and when renewed consent is triggered.',
    relatedDocuments: [
      'terms-and-conditions',
      'scanning-limitations',
    ],
    sections: [
      {
        id: 'uv-tracking',
        heading: '1. Application and Legal Document Version Tracking',
        paragraphs: [
          'Each release of DYNIX TRACE and each document in the Legal & Consent suite carries an explicit version identifier (currently Application Version: 1.0.0; Legal Suite Version: 1.0.0-draft). When you complete the consent step, the active application version and the version string of each legal document are recorded in transient session consent state.',
        ],
      },
      {
        id: 'uv-reconsent',
        heading: '2. Detection Updates & Renewed Consent Triggers',
        paragraphs: [
          'Because game environments and emulator builds evolve frequently, [LEGAL ENTITY NAME] may publish updates to detection logic, supported game profiles, or legal disclosures. When a material update increments the required legal document version in a production build with persistent storage, the application is designed to detect the version mismatch (`requiresUpdatedConsentReview`) and prompt the user to review and accept the updated terms before continuing.',
        ],
      },
    ],
  },

  // 12. UNINSTALLATION AND DATA DELETION INFORMATION
  {
    id: 'uninstallation-deletion',
    shortTitle: 'Uninstall & Deletion',
    title: 'Uninstallation and Data Deletion Information',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'informational',
    requiresCounselReview: false,
    summary:
      'Explains how to uninstall the installed application, what files are removed, and how local data is deleted.',
    relatedDocuments: [
      'privacy-policy',
      'data-collection-storage',
    ],
    sections: [
      {
        id: 'ud-prototype',
        heading: '1. Clearing Data in the Browser Preview',
        paragraphs: [
          'In the standalone browser preview, no files are installed or persisted. Closing or reloading the preview clears all preview preferences and consent selections.',
        ],
      },
      {
        id: 'ud-production',
        heading: '2. Uninstalling the Installed Application & Data Deletion',
        paragraphs: [
          'Uninstall DYNIX TRACE from Windows Settings > Apps > Installed apps, or run "DYNIX TRACE.exe --uninstall" from the installation folder. The uninstaller asks for confirmation and removes the installed application files, the Desktop, Start Menu, and Startup shortcuts created by Setup, and the per-user registry entry under HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\DYNIX TRACE.',
          'Local data under %APPDATA%\\DYNIX TRACE (SQLite scan history, saved settings, AI configuration, and logs) is kept by default and removed only when you select "Also delete local DYNIX TRACE data" in the uninstall confirmation dialog.',
        ],
        bullets: [
          'Per-user installation requires no administrator rights; removing files in protected locations requires the permissions used to create them.',
          'A confirmation dialog is always shown before uninstalling.',
          'Local scan history, settings, logs, and AI configuration are deleted only when the local-data deletion option is checked.',
        ],
      },
    ],
  },

  // 13. WARRANTY DISCLAIMER
  {
    id: 'warranty-disclaimer',
    shortTitle: 'Warranty Disclaimer',
    title: 'Warranty Disclaimer',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'required_terms_license',
    requiresCounselReview: true,
    summary:
      'States that DYNIX TRACE is provided "AS IS" and "AS AVAILABLE" without express or implied warranties, subject to mandatory applicable law.',
    relatedDocuments: [
      'terms-and-conditions',
      'software-license',
      'limitation-of-liability',
      'disclaimer',
    ],
    sections: [
      {
        id: 'wd-asis',
        heading: '1. "AS IS" and "AS AVAILABLE" Provision [COUNSEL REVIEW REQUIRED]',
        paragraphs: [
          'TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW IN [JURISDICTION], DYNIX TRACE, ITS SETUP WIZARD, DETECTION RULES, AND ANY OPTIONAL AI-ASSISTED OUTPUTS ARE PROVIDED "AS IS" AND "AS AVAILABLE", WITH ALL FAULTS AND WITHOUT WARRANTY OF ANY KIND.',
          '[LEGAL ENTITY NAME] AND ITS LICENSORS EXPRESSLY DISCLAIM ALL WARRANTIES, WHETHER EXPRESS, IMPLIED, STATUTORY, OR OTHERWISE, INCLUDING WITHOUT LIMITATION ANY IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, ACCURACY OF DIAGNOSTIC FINDINGS, NON-INFRINGEMENT, OR UNINTERRUPTED OR ERROR-FREE OPERATION.',
        ],
      },
      {
        id: 'wd-statutory',
        heading: '2. Mandatory Consumer Rights Preservation',
        paragraphs: [
          'Some jurisdictions do not allow the exclusion of certain implied warranties or statutory consumer rights. Where such laws apply to you, the exclusions above apply only to the extent permitted by the laws of [JURISDICTION] and your local mandatory consumer protection statutes.',
        ],
      },
    ],
  },

  // 14. LIMITATION OF LIABILITY
  {
    id: 'limitation-of-liability',
    shortTitle: 'Liability Limits',
    title: 'Limitation of Liability',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'required_terms_license',
    requiresCounselReview: true,
    summary:
      'Limits liability for indirect, consequential, or reliance damages arising from use of the software or interpretation of scan findings, subject to applicable law.',
    relatedDocuments: [
      'terms-and-conditions',
      'software-license',
      'warranty-disclaimer',
      'disclaimer',
    ],
    sections: [
      {
        id: 'lol-exclusions',
        heading: '1. Exclusion of Consequential and Reliance Damages [COUNSEL REVIEW REQUIRED]',
        paragraphs: [
          'TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW IN [JURISDICTION], IN NO EVENT SHALL [LEGAL ENTITY NAME], ITS CONTRIBUTORS, OR ITS LICENSORS BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY, OR PUNITIVE DAMAGES, INCLUDING WITHOUT LIMITATION DAMAGES FOR LOSS OF GOODWILL, TOURNAMENT OR COMPETITIVE DISQUALIFICATION, ACCOUNT SUSPENSION, REPUTATIONAL HARM, DATA LOSS, OR WORK STOPPAGE ARISING OUT OF OR RELATED TO YOUR USE OF OR INABILITY TO USE DYNIX TRACE OR ANY RELIANCE ON ITS SCAN FINDINGS OR AI EXPLANATIONS.',
        ],
      },
      {
        id: 'lol-cap',
        heading: '2. Aggregate Liability Cap & Statutory Exceptions',
        paragraphs: [
          'TO THE EXTENT LIABILITY CANNOT BE LAWFULLY EXCLUDED, THE TOTAL CUMULATIVE LIABILITY OF [LEGAL ENTITY NAME] ARISING OUT OF OR RELATING TO THIS AGREEMENT OR THE SOFTWARE SHALL NOT EXCEED THE AMOUNT ACTUALLY PAID BY YOU TO [LEGAL ENTITY NAME] FOR THE SOFTWARE IN THE TWELVE (12) MONTHS PRECEDING THE CLAIM (OR, IF THE SOFTWARE WAS PROVIDED FREE OF CHARGE, THE MINIMUM AMOUNT PERMITTED BY THE LAWS OF [JURISDICTION]).',
          'Nothing in this Agreement excludes or limits liability for death or personal injury caused by negligence, fraud, fraudulent misrepresentation, or any other liability that cannot be excluded under applicable law.',
        ],
      },
    ],
  },

  // 15. CONTACT AND LEGAL NOTICES
  {
    id: 'contact-legal-notices',
    shortTitle: 'Contact & Notices',
    title: 'Contact and Legal Notices',
    version: LEGAL_DOCUMENT_SUITE_VERSION,
    effectiveDate: '[DOCUMENT EFFECTIVE DATE]',
    lastUpdatedDate: '2026-10-20 (Draft - Counsel Review Required)',
    acknowledgementRequirement: 'informational',
    requiresCounselReview: true,
    summary:
      'Provides editable placeholders for the project owner\'s legal entity, contact email, website, jurisdiction, and the 10-point release-readiness checklist.',
    relatedDocuments: [
      'terms-and-conditions',
      'privacy-policy',
      'software-license',
    ],
    sections: [
      {
        id: 'cln-placeholders',
        heading: '1. Publisher & Legal Contact Placeholders [OWNER INPUT REQUIRED]',
        paragraphs: [
          'Before public distribution of DYNIX TRACE, the project owner must replace the following bracketed placeholders with verified legal and contact details:',
        ],
        bullets: [
          'Publisher / Legal Entity: [LEGAL ENTITY NAME]',
          'Legal & Privacy Contact Email: [CONTACT EMAIL]',
          'Official Website / Documentation URL: [OFFICIAL WEBSITE]',
          'Registered Mailing Address: [PHYSICAL / MAILING ADDRESS]',
          'Governing Law & Jurisdiction: [JURISDICTION]',
          'Document Suite Effective Date: [DOCUMENT EFFECTIVE DATE]',
          'Confirmed Software License Model: [SELECTED LICENSE MODEL]',
          'Configured AI Provider & Model (if applicable): [CONFIGURED AI PROVIDER & MODEL]',
        ],
      },
      {
        id: 'cln-no-counsel-claim',
        heading: '2. Legal Review Status Notice',
        paragraphs: [
          'IMPORTANT: These documents have been structured for technical transparency and product readiness, and have NOT been reviewed or approved by an attorney. Do not represent these draft templates as finalized legal advice. Complete the 10-point Production-Readiness Checklist and obtain review from qualified legal counsel prior to public release.',
        ],
      },
    ],
  },
];

export function getLegalDocumentById(id: LegalDocumentId): LegalDocument {
  const found = LEGAL_DOCUMENTS.find((doc) => doc.id === id);
  return found ?? LEGAL_DOCUMENTS[0]!;
}
