import React from 'react';
import { APPLICATION_VERSION } from '../../legal/legalDocuments';

interface LegalVersionLabelProps {
  version: string;
  effectiveDate: string;
  requiresCounselReview?: boolean;
  compact?: boolean;
}

/**
 * Displays legal document version, effective date, and counsel-review status
 * as clean unboxed metadata with typographic separators.
 */
export function LegalVersionLabel({
  version,
  effectiveDate,
  requiresCounselReview = false,
  compact = false,
}: LegalVersionLabelProps) {
  return (
    <div
      className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums text-[#D8E8EC] ${
        compact ? 'text-[10.5px]' : 'text-[11px]'
      }`}
    >
      <span>Doc v{version}</span>
      <span aria-hidden="true" className="text-white/45">
        ·
      </span>
      <span>Effective: {effectiveDate}</span>
      <span aria-hidden="true" className="text-white/45">
        ·
      </span>
      <span>App v{APPLICATION_VERSION}</span>
      {requiresCounselReview && (
        <>
          <span aria-hidden="true" className="text-white/45">
            ·
          </span>
          <span className="text-[#F3C677] font-sans font-medium">
            Draft — Legal Counsel Review Required
          </span>
        </>
      )}
    </div>
  );
}
