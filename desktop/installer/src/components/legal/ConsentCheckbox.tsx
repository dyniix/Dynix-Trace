import React from 'react';
import { Check } from 'lucide-react';

interface ConsentCheckboxProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  requirementTag: 'Required' | 'Optional';
  helperNote?: string;
  documentLinks?: readonly {
    label: string;
    onOpen: () => void;
  }[];
}

/**
 * Accessible Liquid Glass Consent Checkbox control.
 * Keeps opening a referenced document strictly separate from toggling consent.
 */
export function ConsentCheckbox({
  id,
  checked,
  onChange,
  label,
  requirementTag,
  helperNote,
  documentLinks,
}: ConsentCheckboxProps) {
  const isRequired = requirementTag === 'Required';

  return (
    <div className="py-1.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3">
      <label
        htmlFor={id}
        className="group flex items-start gap-2.5 select-none cursor-pointer min-w-0 flex-1"
      >
        <div className="relative flex items-center justify-center mt-0.5 shrink-0">
          <input
            id={id}
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            className="peer absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 m-0"
          />
          <span
            aria-hidden="true"
            className={`w-[16px] h-[16px] rounded-[4px] flex items-center justify-center transition-all duration-150 pointer-events-none ${
              checked
                ? 'bg-[#3CE6CF] border border-[#8CF5E5] text-[#081A1E] shadow-[0_0_10px_rgba(60,230,207,0.45)]'
                : 'bg-[#0C1A1F]/70 border border-white/45 group-hover:border-white/80'
            } peer-focus-visible:ring-2 peer-focus-visible:ring-[#8CF5E5] peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-[#16262B]`}
          >
            <Check
              className={`w-3 h-3 stroke-[3] transition-opacity duration-150 ${
                checked ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-semibold text-white leading-[1.3] drop-shadow-[0_1px_2px_rgba(0,0,0,0.48)]">
            {label}
          </div>
          {helperNote && (
            <p className="text-[11px] text-[#D8E8EC] leading-[1.28] mt-0.5">
              {helperNote}
            </p>
          )}
        </div>
      </label>

      <div className="flex items-center gap-2 pl-6 sm:pl-0 shrink-0">
        {documentLinks &&
          documentLinks.map((link, idx) => (
            <React.Fragment key={link.label}>
              {idx > 0 && (
                <span aria-hidden="true" className="text-[10.5px] text-white/40">
                  ·
                </span>
              )}
              <button
                type="button"
                onClick={link.onOpen}
                className="text-[11px] font-medium text-[#8CF5E5] hover:text-white underline underline-offset-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#8CF5E5] rounded-xs"
              >
                {link.label}
              </button>
            </React.Fragment>
          ))}
        {documentLinks && documentLinks.length > 0 && (
          <span
            aria-hidden="true"
            className="text-[10.5px] text-white/40 hidden sm:inline"
          >
            ·
          </span>
        )}
        <span
          className={`text-[10.5px] font-mono tabular-nums whitespace-nowrap shrink-0 ${
            isRequired ? 'text-[#F3C677]' : 'text-[#B8C9CE]'
          }`}
        >
          {requirementTag}
        </span>
      </div>
    </div>
  );
}
