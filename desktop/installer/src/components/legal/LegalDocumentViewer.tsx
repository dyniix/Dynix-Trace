import React from 'react';
import {
  getLegalDocumentById,
  OWNER_PLACEHOLDERS,
  PRIVACY_DATA_CATEGORIES,
  PRODUCTION_READINESS_CHECKLIST,
  VERIFIED_THIRD_PARTY_PACKAGES,
  type LegalDocument,
  type LegalDocumentId,
} from '../../legal/legalDocuments';
import { LegalVersionLabel } from './LegalVersionLabel';

interface LegalDocumentViewerProps {
  document: LegalDocument;
  onSelectDocument?: (id: LegalDocumentId) => void;
  searchQuery?: string;
  embedded?: boolean;
}

/**
 * High-contrast, structured legal document viewer with hidden scrollbar.
 * When `embedded` is true, renders seamlessly inside the parent single scrollable panel
 * without creating an extra box or nested scroll container.
 */
export function LegalDocumentViewer({
  document,
  onSelectDocument,
  searchQuery = '',
  embedded = false,
}: LegalDocumentViewerProps) {
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSections = normalizedQuery
    ? document.sections.filter(
        (sec) =>
          sec.heading.toLowerCase().includes(normalizedQuery) ||
          sec.paragraphs.some((p) => p.toLowerCase().includes(normalizedQuery)) ||
          (sec.bullets?.some((b) => b.toLowerCase().includes(normalizedQuery)) ?? false)
      )
    : document.sections;

  const containerClass = embedded
    ? 'space-y-3 text-left'
    : 'flex-1 min-w-0 min-h-0 rounded-[10px] glass-inset px-4 py-3 overflow-y-auto no-scrollbar space-y-3';

  return (
    <article aria-label={document.title} className={containerClass}>
      {/* Document Header & Version Metadata */}
      <header className="pb-2 border-b border-white/[0.18]">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-bold text-white tracking-[-0.01em] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
            {document.title}
          </h2>
          <span className="text-[10.5px] font-mono text-[#8CF5E5]">
            Updated: {document.lastUpdatedDate}
          </span>
        </div>
        <div className="mt-0.5">
          <LegalVersionLabel
            version={document.version}
            effectiveDate={document.effectiveDate}
            requiresCounselReview={document.requiresCounselReview}
            compact
          />
        </div>
        <p className="mt-1.5 text-[12px] text-[#EAF3F5] leading-[1.4]">
          {document.summary}
        </p>
      </header>

      {/* Main Document Sections */}
      {filteredSections.length === 0 ? (
        <p className="text-[12px] text-[#D8E8EC] py-2">
          No sections in {document.shortTitle} matched &ldquo;{searchQuery}&rdquo;.
        </p>
      ) : (
        <div className="space-y-3">
          {filteredSections.map((section) => (
            <section key={section.id} className="space-y-1.5">
              <h3 className="text-[12.5px] font-semibold text-white leading-snug">
                {section.heading}
              </h3>
              {section.paragraphs.map((paragraph, pIdx) => (
                <p
                  key={pIdx}
                  className="text-[12px] text-[#ECF5F7] leading-[1.48] font-normal"
                >
                  {paragraph}
                </p>
              ))}
              {section.bullets && section.bullets.length > 0 && (
                <ul className="list-disc pl-4 space-y-1 text-[11.5px] text-[#E6F1F4] leading-[1.42]">
                  {section.bullets.map((bullet, bIdx) => (
                    <li key={bIdx}>{bullet}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Privacy Policy Appendix: 12 Individual Data Categories */}
      {document.id === 'privacy-policy' && !normalizedQuery && (
        <section className="pt-2.5 border-t border-white/[0.18] space-y-2">
          <h3 className="text-[12.5px] font-semibold text-white">
            Detailed Data Category Disclosures (All 12 Inspected Categories)
          </h3>
          <div className="divide-y divide-white/[0.14]">
            {PRIVACY_DATA_CATEGORIES.map((cat) => (
              <div key={cat.id} className="py-2 space-y-1 text-[11.5px]">
                <div className="font-semibold text-[#8CF5E5]">{cat.category}</div>
                <div className="text-[#ECF5F7]">
                  <span className="font-semibold text-white">1. Collected: </span>
                  {cat.collectedStatus}
                </div>
                <div className="text-[#ECF5F7]">
                  <span className="font-semibold text-white">2. Purpose: </span>
                  {cat.purpose}
                </div>
                <div className="text-[#ECF5F7]">
                  <span className="font-semibold text-white">3. Local Storage: </span>
                  {cat.localStorageStatus}
                </div>
                <div className="text-[#ECF5F7]">
                  <span className="font-semibold text-white">
                    4. External Transmission:{' '}
                  </span>
                  {cat.externalTransmissionStatus}
                </div>
                <div className="text-[#ECF5F7]">
                  <span className="font-semibold text-white">5. Retention: </span>
                  {cat.retentionPolicy}
                </div>
                <div className="text-[#ECF5F7]">
                  <span className="font-semibold text-white">6. User Deletion: </span>
                  {cat.userDeletionControl}
                </div>
                <div className="text-[#ECF5F7]">
                  <span className="font-semibold text-white">
                    7. Third-Party Processing:{' '}
                  </span>
                  {cat.thirdPartyProcessing}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Third-Party Software Notices Appendix: Verified package.json Table */}
      {document.id === 'third-party-notices' && !normalizedQuery && (
        <section className="pt-2.5 border-t border-white/[0.18] space-y-2">
          <h3 className="text-[12.5px] font-semibold text-white">
            Verified Third-Party Packages in Current Repository (/package.json)
          </h3>
          <div className="divide-y divide-white/[0.14]">
            {VERIFIED_THIRD_PARTY_PACKAGES.map((pkg) => (
              <div key={pkg.name} className="py-1.5 text-[11.5px]">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-mono font-semibold text-[#8CF5E5]">
                    {pkg.name} ({pkg.versionSpec}) — {pkg.dependencyScope}
                  </span>
                  <span className="font-mono text-[10.5px] text-[#F3C677]">
                    {pkg.verifiedLicenseStatus}
                  </span>
                </div>
                <p className="text-[#ECF5F7] mt-0.5 leading-[1.38]">
                  {pkg.usageInPrototype}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Contact & Legal Notices Appendix: 10-Point Production-Readiness Checklist */}
      {document.id === 'contact-legal-notices' && !normalizedQuery && (
        <section className="pt-2.5 border-t border-white/[0.18] space-y-2">
          <h3 className="text-[12.5px] font-semibold text-white">
            Production-Readiness Checklist (10 Items Before Public Distribution)
          </h3>
          <div className="divide-y divide-white/[0.14]">
            {PRODUCTION_READINESS_CHECKLIST.map((item) => (
              <div key={item.id} className="py-1.5 text-[11.5px]">
                <div className="font-semibold text-[#8CF5E5]">
                  {item.id}. {item.title}
                </div>
                <p className="text-[#ECF5F7] mt-0.5 leading-[1.38]">
                  {item.description}
                </p>
                <div className="text-[10.5px] font-mono text-[#F3C677] mt-0.5">
                  Placeholder / Dependency: {item.ownerPlaceholderOrDependency}
                </div>
              </div>
            ))}
          </div>

          <h3 className="text-[12.5px] font-semibold text-white pt-2">
            Editable Owner Placeholders Summary
          </h3>
          <ul className="list-disc pl-4 space-y-1 text-[11px] text-[#E6F1F4]">
            {OWNER_PLACEHOLDERS.map((ph) => (
              <li key={ph.token}>
                <span className="font-mono text-[#F3C677]">{ph.token}</span>:{' '}
                {ph.description}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Related Documents Quick Links */}
      {onSelectDocument && document.relatedDocuments.length > 0 && (
        <footer className="pt-2 border-t border-white/[0.16] flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[#D8E8EC]">Related Documents:</span>
          {document.relatedDocuments.map((relId) => {
            const relDoc = getLegalDocumentById(relId);
            return (
              <button
                key={relId}
                type="button"
                onClick={() => onSelectDocument(relId)}
                className="text-[#8CF5E5] hover:text-white underline underline-offset-2 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#8CF5E5] rounded px-1"
              >
                {relDoc.shortTitle}
              </button>
            );
          })}
        </footer>
      )}
    </article>
  );
}
