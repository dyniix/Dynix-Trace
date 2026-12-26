import React from 'react';
import type {
  LegalAcknowledgementRequirement,
  LegalDocument,
  LegalDocumentId,
} from '../../legal/legalDocuments';

interface LegalDocumentNavigationProps {
  documents: readonly LegalDocument[];
  activeDocumentId: LegalDocumentId;
  onSelectDocument: (id: LegalDocumentId) => void;
  ariaLabel?: string;
  variant?: 'inline-bar' | 'sidebar';
}

const PRIMARY_QUICK_DOC_IDS: readonly LegalDocumentId[] = [
  'terms-and-conditions',
  'privacy-policy',
  'software-license',
  'ai-processing-disclosure',
  'data-collection-storage',
];

const QUICK_TAB_SHORT_LABELS: Partial<Record<LegalDocumentId, string>> = {
  'terms-and-conditions': 'Terms',
  'privacy-policy': 'Privacy Policy',
  'software-license': 'License',
  'ai-processing-disclosure': 'AI Disclosure',
  'data-collection-storage': 'Data & Storage',
};

function formatRequirementLabel(
  req: LegalAcknowledgementRequirement,
  short = false
): string {
  switch (req) {
    case 'required_terms_license':
    case 'required_privacy':
      return short ? 'Req' : 'Required';
    case 'optional_ai':
      return short ? 'Opt' : 'Optional AI';
    case 'informational':
      return short ? 'Info' : 'Disclosure';
  }
}

/**
 * Clean document switcher for the 15 DYNIX TRACE legal documents.
 * Supports a single-row inline header bar (for the single-panel Legal & Privacy screen)
 * or a full list (for the expanded Review Documents dialog).
 */
export function LegalDocumentNavigation({
  documents,
  activeDocumentId,
  onSelectDocument,
  ariaLabel = 'Legal documents navigation',
  variant = 'inline-bar',
}: LegalDocumentNavigationProps) {
  if (variant === 'inline-bar') {
    const quickDocs = documents.filter((d) => PRIMARY_QUICK_DOC_IDS.includes(d.id));

    return (
      <nav
        aria-label={ariaLabel}
        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 pb-2 mb-2 border-b border-white/[0.18]"
      >
        {/* Quick Tabs for Primary Required & AI Documents */}
        <div className="flex flex-wrap items-center gap-1 min-w-0">
          {quickDocs.map((doc) => {
            const isSelected = doc.id === activeDocumentId;
            const tabLabel = QUICK_TAB_SHORT_LABELS[doc.id] ?? doc.shortTitle;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => onSelectDocument(doc.id)}
                aria-current={isSelected ? 'true' : undefined}
                className={`px-2 py-0.5 rounded-[5px] text-[11px] transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8CF5E5] ${
                  isSelected
                    ? 'bg-[#3CE6CF]/22 text-white font-semibold border border-[#8CF5E5]/65'
                    : 'text-[#DCE9ED] hover:text-white hover:bg-white/[0.08] border border-transparent'
                }`}
              >
                {tabLabel}
              </button>
            );
          })}
        </div>

        {/* Native-Style Selector for All 15 Legal Documents */}
        <div className="flex items-center gap-1.5 min-w-0 max-w-full shrink-0">
          <label
            htmlFor="legal-doc-select"
            className="text-[11px] text-[#D8E8EC] font-medium whitespace-nowrap"
          >
            All ({documents.length}):
          </label>
          <select
            id="legal-doc-select"
            aria-label="Select legal document"
            value={activeDocumentId}
            onChange={(e) => onSelectDocument(e.target.value as LegalDocumentId)}
            className="h-[25px] max-w-[215px] sm:max-w-[225px] px-2 rounded-[6px] bg-[#0B191E]/85 border border-white/[0.28] text-[11px] text-white font-medium truncate focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8CF5E5] cursor-pointer"
          >
            {documents.map((doc, idx) => (
              <option
                key={doc.id}
                value={doc.id}
                className="bg-[#0E1E24] text-white"
              >
                {String(idx + 1).padStart(2, '0')}. {doc.shortTitle} (
                {formatRequirementLabel(doc.acknowledgementRequirement, false)})
              </option>
            ))}
          </select>
        </div>
      </nav>
    );
  }

  return (
    <nav
      aria-label={ariaLabel}
      className="w-full sm:w-[218px] shrink-0 rounded-[10px] glass-inset p-1.5 flex flex-row sm:flex-col gap-1 overflow-x-auto sm:overflow-y-auto no-scrollbar"
    >
      {documents.map((doc, index) => {
        const isSelected = doc.id === activeDocumentId;
        const badgeText = formatRequirementLabel(
          doc.acknowledgementRequirement,
          true
        );
        const isRequired =
          doc.acknowledgementRequirement === 'required_terms_license' ||
          doc.acknowledgementRequirement === 'required_privacy';
        const isOptionalAi = doc.acknowledgementRequirement === 'optional_ai';

        return (
          <button
            key={doc.id}
            type="button"
            onClick={() => onSelectDocument(doc.id)}
            aria-current={isSelected ? 'true' : undefined}
            className={`w-full text-left px-2.5 py-1.5 rounded-[7px] text-[11.5px] leading-tight transition-all duration-150 flex items-center justify-between gap-2 shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8CF5E5] ${
              isSelected
                ? 'bg-[#3CE6CF]/20 text-white font-semibold border border-[#8CF5E5]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                : 'text-[#DCE9ED] hover:text-white hover:bg-white/[0.07] border border-transparent'
            }`}
          >
            <span className="truncate">
              {String(index + 1).padStart(2, '0')}. {doc.shortTitle}
            </span>
            <span
              className={`text-[9.5px] font-mono shrink-0 ${
                isRequired
                  ? 'text-[#F3C677]'
                  : isOptionalAi
                  ? 'text-[#8CF5E5]'
                  : 'text-white/60'
              }`}
            >
              {badgeText}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
