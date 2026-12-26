import React from 'react';
import {
  Cpu,
  Database,
  FileCheck2,
  Layers,
  Lock,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { CAPABILITIES } from '../../installer/installerLogic';
import type { CapabilityItem } from '../../installer/types';
import { PrimaryButton, SecondaryButton } from '../ui/Buttons';
import { CheckboxRow } from '../ui/CheckboxRow';
import { InstallerShell, SectionHeading } from '../ui/InstallerShell';

interface PermissionsScreenProps {
  acknowledged: boolean;
  onToggleAcknowledged: (checked: boolean) => void;
  onBack: () => void;
  onContinue: () => void;
}

function CapabilityIcon({ name }: { name: CapabilityItem['iconName'] }) {
  const iconClass =
    'w-[14px] h-[14px] text-[#4EF2CA] drop-shadow-[0_0_5px_rgba(78,242,202,0.55)] shrink-0';
  switch (name) {
    case 'cpu':
      return <Cpu className={iconClass} aria-hidden="true" />;
    case 'file-check':
      return <FileCheck2 className={iconClass} aria-hidden="true" />;
    case 'shield-check':
      return <ShieldCheck className={iconClass} aria-hidden="true" />;
    case 'layers':
      return <Layers className={iconClass} aria-hidden="true" />;
    case 'lock':
      return <Lock className={iconClass} aria-hidden="true" />;
    case 'database':
      return <Database className={iconClass} aria-hidden="true" />;
  }
}

export function PermissionsScreen({
  acknowledged,
  onToggleAcknowledged,
  onBack,
  onContinue,
}: PermissionsScreenProps) {
  return (
    <InstallerShell
      stepIndicator="Step 2 of 4"
      footer={
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full">

    {/* LEFT SIDE — Checkbox and acknowledgement text */}
    <div className="min-w-0 flex-1 max-w-[560px]">
      <CheckboxRow
        id="permissions-acknowledgement-checkbox"
        checked={acknowledged}
        onChange={onToggleAcknowledged}
        label="I understand what DYNIX TRACE is designed to inspect and how access may depend on Windows permissions."
      />
    </div>

    {/* RIGHT SIDE — Back and Continue buttons */}
    <div className="flex items-center justify-end gap-2 shrink-0">
      <SecondaryButton onClick={onBack}>
        Back
      </SecondaryButton>

      <PrimaryButton
        disabled={!acknowledged}
        onClick={onContinue}
      >
        Continue
      </PrimaryButton>
    </div>

  </div>
}

    >
      <SectionHeading
        title="Your PC. Your Control."
        description="Review the system information DYNIX TRACE may inspect during a scan. Evidence collection is designed to be read-only."
      />

      {/* Six Single-Column Capability Rows inside fixed 860x560 window */}
      <section
        aria-label="Planned scanner capabilities"
        className="border-t border-white/[0.26] stagger-2"
      >
        {CAPABILITIES.map((cap) => (
          <div
            key={cap.id}
            className="glass-capability-row py-[5.5px] border-b border-white/[0.24] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4"
          >
            <div className="flex items-center gap-3 shrink-0">
              <div className="w-[27px] h-[27px] rounded-[7px] glass-icon-pebble flex items-center justify-center shrink-0">
                <CapabilityIcon name={cap.iconName} />
              </div>
              <h2
                className={`text-[13px] font-semibold text-white leading-[1.2] drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)] ${
                  cap.id === 'windows-security-metadata'
                    ? 'max-w-[130px]'
                    : 'whitespace-nowrap'
                }`}
              >
                {cap.title}
              </h2>
            </div>
            <p
              className={`text-[12px] sm:text-[12.5px] text-[#F0F7F9] leading-[1.28] sm:text-right pl-9 sm:pl-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.48)] ${
                cap.id === 'emulator-inspection' ? 'max-w-[540px]' : 'max-w-[585px]'
              }`}
            >
              {cap.description}
            </p>
          </div>
        ))}
      </section>

      {/* Frosted glass "Privacy by Design" chamber sitting flush against footer line */}
      <section
        aria-label="Privacy by Design"
        className="mt-auto pt-2 pb-2 px-3.5 rounded-t-[10px] rounded-b-none border-b-0 glass-inset flex items-start gap-3 stagger-3"
      >
        <Shield
          aria-hidden="true"
          className="w-4 h-4 text-[#4EF2CA] drop-shadow-[0_0_6px_rgba(78,242,202,0.5)] shrink-0 mt-0.5"
        />
        <div className="min-w-0">
          <h2 className="text-[12.5px] font-bold text-white leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
            Privacy by Design
          </h2>
          <p className="text-[11.5px] sm:text-[12px] text-[#ECF5F7] leading-[1.34] mt-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]">
            DYNIX TRACE is designed to collect relevant evidence without modifying inspected files
            or changing Windows security settings. Access depends on Windows permissions and the
            selected scan scope.
          </p>
        </div>
      </section>
    </InstallerShell>
  );
}
