import React from 'react';
import { Check } from 'lucide-react';
import { PrimaryButton } from '../ui/Buttons';
import { InstallerShell, SectionHeading } from '../ui/InstallerShell';

interface FinishedScreenProps {
  onReturnToStart: () => void;
}

export function FinishedScreen({ onReturnToStart }: FinishedScreenProps) {
  return (
    <InstallerShell
      stepIndicator="Finished"
      footer={
        <div className="flex items-center justify-end">
          <PrimaryButton onClick={onReturnToStart}>
            Return to Start
          </PrimaryButton>
        </div>
      }
    >
      <div className="flex-1 flex flex-col items-start justify-center py-6">
        <div className="w-10 h-10 rounded-full glass-icon-pebble flex items-center justify-center mb-3.5 stagger-1">
          <Check className="w-4 h-4 text-[#3CE6CF]" aria-hidden="true" />
        </div>
        <SectionHeading
          title="Preview Finished"
          description="You can close this browser preview window when you're ready."
        />
        <p className="text-[12.5px] text-[#EAF3F5] max-w-[56ch] leading-relaxed drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] stagger-2">
          No software was installed. Selecting Return to Start clears the preview acknowledgements,
          restores the default example installation path and shortcut preferences, and restarts the
          wizard from the boot screen.
        </p>
      </div>
    </InstallerShell>
  );
}
