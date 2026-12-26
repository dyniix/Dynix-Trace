import React from 'react';
import { Check } from 'lucide-react';

interface CheckboxControlProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  subtleNote?: string;
  disabled?: boolean;
}

export function CheckboxRow({
  id,
  checked,
  onChange,
  label,
  description,
  subtleNote,
  disabled = false,
}: CheckboxControlProps) {
  return (
    <label
      htmlFor={id}
      className={`group flex items-start gap-3 py-1 select-none ${
        disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <div className="relative flex items-center justify-center mt-0.5 shrink-0">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 m-0"
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none w-[18px] h-[18px] rounded-[4px] border flex items-center justify-center transition-all duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-[#8CF5E5] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#1D2C31] ${
            checked
              ? 'bg-gradient-to-b from-[#4EF2CA]/80 to-[#1B6A6E]/90 border-white/80 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.6),0_0_10px_rgba(78,242,202,0.4)]'
              : 'bg-black/20 border-white/35 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] group-hover:border-white/65'
          }`}
        >
          {checked && <Check className="w-3.5 h-3.5 stroke-[2.8]" />}
        </span>
      </div>
      <div className="flex flex-col min-w-0">
        <span className="text-[13.5px] font-semibold text-white leading-[1.35] drop-shadow-[0_1px_2px_rgba(0,0,0,0.48)] group-hover:text-white transition-colors">
          {label}
        </span>
        {description && (
          <span className="text-[12.5px] text-[#E4EEF1] leading-relaxed mt-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]">
            {description}
          </span>
        )}
        {subtleNote && (
          <span className="text-[12px] text-[#C8D8DD] leading-relaxed mt-1 drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]">
            {subtleNote}
          </span>
        )}
      </div>
    </label>
  );
}
