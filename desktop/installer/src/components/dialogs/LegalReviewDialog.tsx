import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import {
  getLegalDocumentById,
  LEGAL_DOCUMENTS,
  OWNER_PLACEHOLDERS,
  PRODUCTION_READINESS_CHECKLIST,
  type LegalDocumentId,
} from '../../legal/legalDocuments';
import { LegalDocumentNavigation } from '../legal/LegalDocumentNavigation';
import { LegalDocumentViewer } from '../legal/LegalDocumentViewer';
import { LegalVersionLabel } from '../legal/LegalVersionLabel';
import { PrimaryButton, SecondaryButton } from '../ui/Buttons';

interface LegalReviewDialogProps {
  isOpen: boolean;
  activeDocumentId: LegalDocumentId;
  onSelectDocument: (id: LegalDocumentId) => void;
  onClose: () => void;
}

type ReviewTabMode = 'documents' | 'readiness';

/**
 * Full-window Liquid Glass Legal Review & Production-Readiness Dialog.
 * Triggered by the "Review Documents" action on LegalConsentScreen.
 */
export function LegalReviewDialog({
  isOpen,
  activeDocumentId,
  onSelectDocument,
  onClose,
}: LegalReviewDialogProps) {
  const [tabMode, setTabMode] = useState<ReviewTabMode>('documents');
  const [searchQuery, setSearchQuery] = useState('');
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 20);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredDocuments = normalizedQuery
    ? LEGAL_DOCUMENTS.filter(
        (doc) =>
          doc.title.toLowerCase().includes(normalizedQuery) ||
          doc.summary.toLowerCase().includes(normalizedQuery) ||
          doc.sections.some(
            (s) =>
              s.heading.toLowerCase().includes(normalizedQuery) ||
              s.paragraphs.some((p) => p.toLowerCase().includes(normalizedQuery)) ||
              (s.bullets?.some((b) => b.toLowerCase().includes(normalizedQuery)) ??
                false)
          )
      )
    : LEGAL_DOCUMENTS;

  const activeDocument = getLegalDocumentById(activeDocumentId);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-[#030506]/82"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-review-dialog-title"
        className="w-full max-w-[820px] h-[515px] max-h-[calc(100vh-24px)] rounded-[14px] glass-dialog flex flex-col justify-between overflow-hidden animate-screen-enter"
      >
        {/* Dialog Header */}
        <div className="px-5 py-3 border-b border-white/[0.24] flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="legal-review-dialog-title"
              className="text-[15.5px] font-bold text-white leading-tight truncate"
            >
              DYNIX TRACE — Legal Document Suite & Release Readiness
            </h2>
            <div className="mt-0.5">
              <LegalVersionLabel
                version={activeDocument.version}
                effectiveDate={activeDocument.effectiveDate}
                requiresCounselReview
                compact
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Functional Segmented View Switcher */}
            <div className="flex items-center gap-1 p-0.5 rounded-[8px] bg-[#0B191E]/75 border border-white/25">
              <button
                type="button"
                onClick={() => setTabMode('documents')}
                className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tabMode === 'documents'
                    ? 'bg-[#3CE6CF]/25 text-white border border-[#8CF5E5]/60'
                    : 'text-[#D8E8EC] hover:text-white'
                }`}
              >
                All 15 Documents
              </button>
              <button
                type="button"
                onClick={() => setTabMode('readiness')}
                className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tabMode === 'readiness'
                    ? 'bg-[#3CE6CF]/25 text-white border border-[#8CF5E5]/60'
                    : 'text-[#D8E8EC] hover:text-white'
                }`}
              >
                Release Readiness (10)
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close legal review dialog"
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8CF5E5]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Dialog Body */}
        {tabMode === 'documents' ? (
          <div className="flex-1 min-h-0 flex flex-col px-5 py-3 gap-2.5 overflow-hidden">
            {/* Search Filter Input */}
            <div className="relative flex items-center shrink-0">
              <Search
                className="w-3.5 h-3.5 text-[#8CF5E5] absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search across all 15 legal documents, data categories, or placeholders…"
                aria-label="Search legal documents in review dialog"
                className="glass-input w-full h-[32px] pl-8 pr-3 rounded-[8px] text-[12px] placeholder-white/55 focus:outline-none"
              />
            </div>

            <div className="flex-1 min-h-0 flex flex-col sm:flex-row gap-3 overflow-hidden">
              <LegalDocumentNavigation
                variant="sidebar"
                documents={
                  filteredDocuments.length > 0 ? filteredDocuments : LEGAL_DOCUMENTS
                }
                activeDocumentId={activeDocumentId}
                onSelectDocument={onSelectDocument}
                ariaLabel="Review dialog document navigation"
              />
              <LegalDocumentViewer
                document={activeDocument}
                onSelectDocument={onSelectDocument}
                searchQuery={searchQuery}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 px-5 py-3 overflow-y-auto no-scrollbar space-y-3">
            <div className="p-3 rounded-[9px] glass-inset text-[12px] text-[#EAF3F5] leading-[1.45]">
              <strong className="text-white">
                Pre-Distribution Legal & Technical Verification Notice:
              </strong>{' '}
              This checklist identifies the 10 mandatory items and editable owner placeholders that must be verified and finalized with qualified legal counsel before distributing DYNIX TRACE publicly.
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PRODUCTION_READINESS_CHECKLIST.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-[9px] bg-[#0B191E]/60 border border-white/[0.22] space-y-1 text-[11.5px]"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-white">
                      {String(item.id).padStart(2, '0')}. {item.title}
                    </span>
                    <span className="font-mono text-[10px] text-[#F3C677] shrink-0">
                      Pending Owner Input
                    </span>
                  </div>
                  <p className="text-[#EAF3F5] leading-[1.38]">{item.description}</p>
                  <div className="text-[10.5px] font-mono text-[#8CF5E5]">
                    Scope: {item.ownerPlaceholderOrDependency}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-[9px] bg-[#0B191E]/60 border border-white/[0.22] space-y-1.5">
              <h3 className="text-[12.5px] font-semibold text-white">
                Editable Owner Placeholders Remaining in Legal Templates
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                {OWNER_PLACEHOLDERS.map((ph) => (
                  <div key={ph.token} className="text-[#EAF3F5]">
                    <span className="font-mono font-semibold text-[#F3C677]">
                      {ph.token}
                    </span>{' '}
                    — {ph.description}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Dialog Footer */}
        <div className="px-5 py-2.5 border-t border-white/[0.24] flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11.5px] text-[#D8E8EC]">
            Opening or reading documents does not automatically select consent checkboxes.
          </span>
          <div className="flex items-center gap-2.5">
            {tabMode === 'documents' ? (
              <SecondaryButton onClick={() => setTabMode('readiness')}>
                View Readiness Checklist
              </SecondaryButton>
            ) : (
              <SecondaryButton onClick={() => setTabMode('documents')}>
                Back to Documents
              </SecondaryButton>
            )}
            <PrimaryButton ref={closeButtonRef} onClick={onClose}>
              Done Reviewing
            </PrimaryButton>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
