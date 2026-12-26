import React from 'react';
import { hasRequiredLegalConsent } from '../../installer/installerLogic';
import type { LegalConsentState } from '../../installer/types';
import { ConsentCheckbox } from '../legal/ConsentCheckbox';
import { PrimaryButton } from '../ui/Buttons';
import { InstallerShell, SectionHeading } from '../ui/InstallerShell';

interface LegalConsentScreenProps {
  consent: LegalConsentState;
  onUpdateConsent: (
    patch: Partial<
      Pick<
        LegalConsentState,
        | 'termsAndLicenseAccepted'
        | 'privacyPolicyRead'
        | 'optionalAiConsentAccepted'
      >
    >
  ) => void;
  onContinue: () => void;
}

const STREAMLINED_LEGAL_SECTIONS = [
  {
    id: 'terms-and-conditions',
    heading: '1. Terms & Conditions (Scope, Eligibility & User Responsibility)',
    body: 'DYNIX TRACE ("Software") is a read-only Windows PC diagnostic and investigation utility provided by [LEGAL ENTITY NAME] (Effective: [DOCUMENT EFFECTIVE DATE]). By installing or using the Software, you confirm that you have legal capacity and explicit authorization to inspect the target computer, processes, files, and environments. Accepting these Terms does not grant legal or technical authority to access third-party devices without permission. You are solely responsible for verifying scan findings before taking any action. When this wizard runs as DYNIX TRACE Setup, accepting these terms allows setup to install DYNIX TRACE v1.0.0 to your chosen folder and create only the shortcuts and per-user uninstall entry you confirm. When this page is opened as a standalone browser preview, nothing is installed or changed on your computer.',
  },
  {
    id: 'software-license',
    heading: '2. Software License Agreement',
    body: 'Subject to these Terms, [LEGAL ENTITY NAME] grants you a limited, non-exclusive, non-transferable, revocable license under [SELECTED LICENSE MODEL] to install and use DYNIX TRACE for authorized diagnostic purposes. You may not redistribute, sublicense, sell, modify, or reverse engineer the Software except where explicitly permitted by applicable law. All intellectual property rights remain with [LEGAL ENTITY NAME] and its licensors.',
  },
  {
    id: 'acceptable-use',
    heading: '3. Acceptable Use Policy',
    body: "You must not use DYNIX TRACE to access systems without authorization, harvest another person's private data, bypass or disable operating-system security controls, alter or damage inspected files, or publicly accuse or harass individuals based solely on unverified scan indicators or AI-generated summaries.",
  },
  {
    id: 'privacy-policy',
    heading: '4. Privacy Policy & 12 Inspected Data Categories',
    body: 'During a user-initiated scan in the desktop application, DYNIX TRACE is designed to inspect 12 specific categories in a read-only manner: (1) running process metadata, (2) executable file paths, (3) SHA-256 file hashes, (4) digital-signature status, (5) supported emulator metadata, (6) scan timestamps, (7) game profile selections, (8) detection findings, (9) local scan history, (10) application diagnostic logs, (11) optional AI requests/responses (only if AI analysis is enabled), and (12) related network requests to configured providers. Setup itself holds your choices in memory only and does not transmit them.',
  },
  {
    id: 'data-collection-storage',
    heading: '5. Data Collection, Local Storage & Retention Disclosure',
    body: 'Evidence inspection is read-only and does not alter inspected game or system files. The installed application stores its local database and settings under %APPDATA%\\DYNIX TRACE\\data on this Windows account and writes local diagnostic logs under %APPDATA%\\DYNIX TRACE\\logs. No telemetry is sent. Scan evidence is transmitted externally only if you configure a provider and explicitly request optional AI analysis. Retention schedules are governed by [DATA RETENTION SCHEDULE].',
  },
  {
    id: 'ai-processing-disclosure',
    heading: '6. Optional AI Processing Disclosure',
    body: 'Deterministic scanning runs locally without requiring AI, and no AI provider or API key is bundled with setup. If you later configure optional AI-assisted analysis, selected scan evidence (such as process names, file paths, hash summaries, and signature status) may be sent to the provider and model you configure ([CONFIGURED AI PROVIDER & MODEL]). AI explanations are optional, non-authoritative, and may be inaccurate; AI service unavailability does not block local scanning.',
  },
  {
    id: 'security-and-permissions',
    heading: '7. Security & Windows Permission Disclosure',
    body: 'Setup writes only to the installation folder you confirm, your Desktop or Start Menu shortcuts if selected, your Startup folder if selected, and the per-user uninstall entry under HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\DYNIX TRACE. Setup does not grant administrator privileges or bypass Windows access controls. Standard user-mode scans inspect only processes and files accessible to the current Windows account; deeper inspection requires separate Windows UAC consent.',
  },
  {
    id: 'scanning-limitations-disclaimer',
    heading: '8. Scanning Limitations & General Disclaimer',
    body: 'A scan is a point-in-time snapshot of available evidence and does not guarantee 100% detection accuracy or system integrity. Results may include false positives or miss concealed activity. Unsigned executables or modified files are not automatic proof of cheating or malice. Coverage varies across desktop games, emulators, and game updates. DYNIX TRACE is an independent utility and is not endorsed by Microsoft, game publishers, or emulator vendors.',
  },
  {
    id: 'third-party-notices',
    heading: '9. Third-Party Software Notices',
    body: 'DYNIX TRACE includes open-source packages (including Electron, React, Fastify, and their transitive dependencies). Each component remains under its own license; package manifests in the distribution identify the included packages. A complete third-party license notice inventory must be reviewed before public distribution. Nothing in these terms alters rights granted by those licenses.',
  },
  {
    id: 'updates-and-uninstallation',
    heading: '10. Updates, Versioning & Uninstallation / Data Deletion',
    body: 'Detection rules, application versions, and legal terms may be updated over time; material changes to legal terms or data handling require renewed consent. Running DYNIX TRACE Setup again can upgrade an existing installation. Uninstall from Windows Settings > Apps or run "DYNIX TRACE.exe --uninstall". Uninstall removes the installed application, its shortcuts, and its per-user uninstall entry. Local data under %APPDATA%\\DYNIX TRACE is removed only if you explicitly select the "Also delete local DYNIX TRACE data" option. Closing this browser preview discards preview state only.',
  },
  {
    id: 'warranty-and-liability',
    heading: '11. Warranty Disclaimer & Limitation of Liability',
    body: 'THE SOFTWARE IS PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, OR NON-INFRINGEMENT. TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW IN [JURISDICTION], [LEGAL ENTITY NAME] SHALL NOT BE LIABLE FOR INDIRECT, INCIDENTAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES ARISING FROM THE USE OR INABILITY TO USE THE SOFTWARE OR RELIANCE ON SCAN RESULTS.',
  },
  {
    id: 'governing-law-and-contact',
    heading: '12. Governing Law, Jurisdiction & Contact Notices',
    body: 'These terms are governed by the laws of [JURISDICTION], without regard to conflict-of-law principles. Before public distribution, all bracketed owner placeholders must be finalized and reviewed by qualified legal counsel. For legal notices, privacy requests, or support inquiries, contact [LEGAL ENTITY NAME] at [CONTACT EMAIL], [PHYSICAL / MAILING ADDRESS], or [OFFICIAL WEBSITE].',
  },
] as const;

/**
 * Step 1 of 4: Legal & Privacy Consent Screen
 * Clean single scrollable panel containing concise summaries of the complete
 * Terms & Conditions and all legal disclosures, with consent checkboxes at the very end.
 * Consent selections are kept in transient window memory only.
 */
export function LegalConsentScreen({
  consent,
  onUpdateConsent,
  onContinue,
}: LegalConsentScreenProps) {
  const canProceed = hasRequiredLegalConsent(consent);

  return (
    <InstallerShell
      stepIndicator="Step 1 of 4"
      footer={
        <div className="flex items-center justify-end">
          <PrimaryButton disabled={!canProceed} onClick={onContinue}>
            Continue
          </PrimaryButton>
        </div>
      }
    >
      <SectionHeading
        title="Legal & Privacy"
        description="Review the summarized draft agreement and disclosures below, then scroll to the end to accept. Owner placeholders remain and legal counsel review is pending."
      />

      {/* SINGLE SIMPLE SCROLLABLE PANEL - Complete Concise Summaries first, Consent Checkboxes at the bottom */}
      <section
        aria-label="Legal agreement and consent panel"
        className="flex-1 min-h-0 mb-2.5 rounded-[11px] glass-inset px-4 py-3.5 overflow-y-auto no-scrollbar space-y-3.5 stagger-2"
      >
        <div className="space-y-3">
          {STREAMLINED_LEGAL_SECTIONS.map((sec) => (
            <div
              key={sec.id}
              className="space-y-1 pb-2.5 last:pb-0 border-b last:border-b-0 border-white/[0.12]"
            >
              <h2 className="text-[12.5px] font-semibold text-white leading-snug">
                {sec.heading}
              </h2>
              <p className="text-[11.75px] text-[#ECF5F7] leading-[1.48]">
                {sec.body}
              </p>
            </div>
          ))}
        </div>

        {/* Consent Checkboxes placed at the very end of the scrollable document */}
        <div
          aria-label="User consent acknowledgements"
          className="pt-3 border-t border-white/[0.24] divide-y divide-white/[0.14]"
        >
          <ConsentCheckbox
            id="consent-terms-and-license"
            checked={consent.termsAndLicenseAccepted}
            onChange={(checked) =>
              onUpdateConsent({ termsAndLicenseAccepted: checked })
            }
            label="I have read and agree to the Terms and Conditions and Software License Agreement."
            requirementTag="Required"
          />

          <ConsentCheckbox
            id="consent-privacy-policy"
            checked={consent.privacyPolicyRead}
            onChange={(checked) =>
              onUpdateConsent({ privacyPolicyRead: checked })
            }
            label="I have read the Privacy Policy and understand how data may be processed."
            requirementTag="Required"
          />

          <ConsentCheckbox
            id="consent-optional-ai"
            checked={consent.optionalAiConsentAccepted}
            onChange={(checked) =>
              onUpdateConsent({ optionalAiConsentAccepted: checked })
            }
            label="I understand that if I later enable optional AI-assisted analysis, selected scan information may be transmitted to the AI provider I configure."
            requirementTag="Optional"
          />
        </div>
      </section>
    </InstallerShell>
  );
}
