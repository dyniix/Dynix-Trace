import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Folder } from 'lucide-react';
import { EXAMPLE_DIRECTORY_PATHS } from '../../installer/installerLogic';
import { PrimaryButton, SecondaryButton } from '../ui/Buttons';

interface DirectoryPickerDialogProps {
  isOpen: boolean;
  currentPath: string;
  onSelectPath: (newPath: string) => void;
  onCancel: () => void;
}

export function DirectoryPickerDialog({
  isOpen,
  currentPath,
  onSelectPath,
  onCancel,
}: DirectoryPickerDialogProps) {
  const [selectedCandidate, setSelectedCandidate] = useState<string>(
    EXAMPLE_DIRECTORY_PATHS[0].path
  );
  const firstOptionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isOpen) {
      const matching = EXAMPLE_DIRECTORY_PATHS.find(
        (item) => item.path.toLowerCase() === currentPath.trim().toLowerCase()
      );
      setSelectedCandidate(matching ? matching.path : EXAMPLE_DIRECTORY_PATHS[0].path);

      const timer = window.setTimeout(() => {
        firstOptionRef.current?.focus();
      }, 15);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen, currentPath]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030506]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prototype-dir-picker-title"
      aria-describedby="prototype-dir-picker-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
    >
      <div className="glass-dialog w-full max-w-[520px] rounded-[12px] overflow-hidden animate-screen-enter">
        <div className="px-5 py-4 border-b border-white/[0.12]">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.10em] text-[#85F7E6]">
            BROWSER PREVIEW DIRECTORY PICKER
          </div>
          <h2
            id="prototype-dir-picker-title"
            className="text-[16px] font-semibold text-[#F7FAFC] mt-0.5"
          >
            Choose an Example Installation Location
          </h2>
          <p
            id="prototype-dir-picker-desc"
            className="text-[12.5px] text-[#A1ADB7] mt-1 leading-relaxed"
          >
            This preview does not access the Windows filesystem or create folders. Choose an
            illustrative path below to populate the installation location field. Inside
            DYNIX TRACE Setup, Browse opens the native Windows folder picker instead.
          </p>
        </div>

        <div className="p-4 space-y-2 max-h-[280px] overflow-y-auto">
          {EXAMPLE_DIRECTORY_PATHS.map((item, idx) => {
            const isSelected = selectedCandidate === item.path;
            return (
              <button
                key={item.path}
                ref={idx === 0 ? firstOptionRef : undefined}
                type="button"
                onClick={() => setSelectedCandidate(item.path)}
                aria-pressed={isSelected}
                className={`w-full text-left px-3.5 py-2.5 rounded-[8px] transition-all duration-150 flex items-start gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#85F7E6] cursor-pointer ${
                  isSelected
                    ? 'glass-capability-row glass-capability-row-active'
                    : 'glass-inset hover:border-white/[0.28]'
                }`}
              >
                <Folder
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    isSelected ? 'text-[#85F7E6]' : 'text-[#A1ADB7]'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-[#F7FAFC]">{item.label}</div>
                  <div className="text-[12px] font-mono text-[#A1ADB7] break-all mt-0.5">
                    {item.path}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="glass-footer px-5 py-3.5 flex items-center justify-end gap-2.5">
          <SecondaryButton onClick={onCancel}>Cancel</SecondaryButton>
          <PrimaryButton onClick={() => onSelectPath(selectedCandidate)}>
            Select
          </PrimaryButton>
        </div>
      </div>
    </div>,
    document.body
  );
}
