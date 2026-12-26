import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { PrimaryButton } from '../ui/Buttons';

interface LaunchInfoDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export function LaunchInfoDialog({ isOpen, onClose }: LaunchInfoDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isOpen) {
      const timer = window.setTimeout(() => {
        closeButtonRef.current?.focus();
      }, 15);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030506]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="launch-info-dialog-title"
      aria-describedby="launch-info-dialog-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="glass-dialog w-full max-w-[440px] rounded-[12px] overflow-hidden animate-screen-enter">
        <div className="p-5">
          <div className="flex items-start gap-3.5">
            <div className="w-8 h-8 rounded-[8px] glass-icon-pebble flex items-center justify-center shrink-0 mt-0.5">
              <Info className="w-4 h-4 text-[#85F7E6]" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="launch-info-dialog-title"
                className="text-[15.5px] font-semibold text-[#F7FAFC]"
              >
                Launch is only available in DYNIX TRACE Setup.
              </h2>
              <p
                id="launch-info-dialog-desc"
                className="mt-1.5 text-[13px] text-[#A1ADB7] leading-relaxed"
              >
                This browser preview does not install DYNIX TRACE, so there is no installed
                application to launch. Inside the desktop Setup app, the Launch button starts the
                installed application from its installation folder.
              </p>
            </div>
          </div>
        </div>

        <div className="glass-footer px-5 py-3 flex items-center justify-end">
          <PrimaryButton ref={closeButtonRef} onClick={onClose}>
            Close
          </PrimaryButton>
        </div>
      </div>
    </div>,
    document.body
  );
}
