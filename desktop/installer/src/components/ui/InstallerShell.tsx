import React, { createContext, useContext } from 'react';
import { Minus, X } from 'lucide-react';
import type { InstallationPreferences, LegalConsentState } from '../../installer/types';
import { BackgroundVideo } from './BackgroundVideo';

function getNativeWindowBridge() {
  if (typeof window === 'undefined') return null;
  const bridge = window.dynixInstaller;
  if (!bridge || bridge.isNativeConnected !== true) return null;
  if (
    typeof bridge.minimizeInstaller !== 'function' ||
    typeof bridge.closeInstaller !== 'function'
  ) {
    return null;
  }
  return bridge;
}

export type PageTransitionDirection = 'from-boot' | 'forward' | 'backward';

interface InstallerFrameContextValue {
  insidePersistentFrame: boolean;
  transitionDirection: PageTransitionDirection;
}

export const InstallerFrameContext = createContext<InstallerFrameContextValue>({
  insidePersistentFrame: false,
  transitionDirection: 'forward',
});

interface PersistentWindowFrameProps {
  children: React.ReactNode;
  overlay?: React.ReactNode;
  transitionDirection?: PageTransitionDirection;
}

/**
 * Persistent fixed-size (860×560, BlueStacks-style) Windows desktop installer window frame.
 * Layering order:
 * 1. Background video (BackgroundVideo — continuous native loop, full viewport)
 * 2. Minimal background overlay (only if needed)
 * 3. Existing Liquid Glass UI frame
 * 4. Existing interactive controls and content
 */
export function PersistentInstallerWindow({
  children,
  overlay,
  transitionDirection = 'forward',
}: PersistentWindowFrameProps) {
  const nativeBridge = getNativeWindowBridge();

  return (
    <div className="glass-environment relative h-screen w-screen overflow-hidden text-white">
      {/* Edge-to-edge Liquid Glass UI window frame (no outer bezel ring) */}
      <div
        data-testid="installer-window"
        className="glass-window-frame relative z-10 flex h-full w-full flex-col justify-between overflow-hidden"
      >
    {/* Background video — confined to installer window */}
    <BackgroundVideo />

    {/* Subtle readability veil */}
    <div aria-hidden="true" className="glass-contrast-veil absolute inset-0 z-0" />

        {/* Active Screen Content */}
        <InstallerFrameContext.Provider
          value={{
            insidePersistentFrame: true,
            transitionDirection,
          }}
        >
          <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
            {children}
          </div>
        </InstallerFrameContext.Provider>

        {/* Optional Cross-Dissolve Boot Overlay Layer */}
        {overlay}

        {/* Frameless native window controls (hidden in browser preview).
            The wrapper shares the header's 44px row so the pill is vertically
            centered inside the header instead of straddling its border. */}
        {nativeBridge && (
          <div
            data-testid="installer-window-controls"
            className="window-no-drag absolute right-3 top-0 z-40 flex h-11 items-center"
          >
            <div className="window-controls flex items-center gap-0.5">
              <button
                type="button"
                aria-label="Minimize setup window"
                title="Minimize"
                className="window-control-button"
                onClick={() => void nativeBridge.minimizeInstaller?.()}
              >
                <Minus aria-hidden="true" className="size-3.5" strokeWidth={2} />
              </button>
              <button
                type="button"
                aria-label="Close setup window"
                title="Close"
                className="window-control-button window-control-button--close"
                onClick={() => void nativeBridge.closeInstaller?.()}
              >
                <X aria-hidden="true" className="size-3.5" strokeWidth={2} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface InstallerShellProps {
  children: React.ReactNode;
  footer?: React.ReactNode;
  stepIndicator?: string;
}

/**
 * Reusable single-column Sculpted Liquid Glass desktop installer shell:
 * - Clean DYNIX TRACE / SETUP top header with smooth Step indicator badge
 * - Choreographed directional slow-glide page animation
 * - Completely hidden scrollbar system (zero side scroll assist rail or visible scrollbars)
 * - Pinned bottom glass footer
 */
export function InstallerShell({ children, footer, stepIndicator }: InstallerShellProps) {
  const { insidePersistentFrame, transitionDirection } =
    useContext(InstallerFrameContext);

  let pageAnimClass = '';
  if (transitionDirection === 'backward') {
    pageAnimClass = 'animate-page-backward';
  } else if (transitionDirection === 'forward') {
    pageAnimClass = 'animate-page-forward';
  }

  const footerAnimClass =
    transitionDirection === 'from-boot' ? '' : 'animate-footer-settle';

  const hasNativeControls = getNativeWindowBridge() !== null;

  const shellInterior = (
    <>
      {/* Top Header Bar — doubles as the frameless window's drag handle */}
      <header
        className="glass-header window-drag-region relative z-10 mx-2 px-5 sm:px-6 h-11 flex items-center justify-between gap-4 shrink-0"
        style={hasNativeControls ? { paddingRight: '92px' } : undefined}
      >
        <div className="flex items-center gap-1.5 text-[12px] tracking-[0.07em] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
          <span className="font-medium text-white/95">DYNIX TRACE</span>
          <span aria-hidden="true" className="text-white/75">/</span>
          <span className="font-medium text-white/90">SETUP</span>
        </div>
        {stepIndicator && (
          <span
            key={stepIndicator}
            className="animate-step-badge text-[12px] font-normal text-white/90 whitespace-nowrap shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
          >
            {stepIndicator}
          </span>
        )}
      </header>

      {/* Main Content Area — Hidden scrollbar, zero side scroll-assist arrows */}
      <div className="relative z-10 flex-1 min-h-0 flex overflow-hidden mx-2">
        <main
          className={`flex-1 min-w-0 min-h-0 overflow-y-auto no-scrollbar flex flex-col px-5 sm:px-6 pt-2.5 pb-0 ${pageAnimClass}`}
        >
          {children}
        </main>
      </div>

      {/* Pinned Bottom Glass Footer */}
      {footer && (
        <footer className="glass-footer relative z-10 mx-2 px-5 sm:px-6 py-2 shrink-0">
          <div className={footerAnimClass}>{footer}</div>
        </footer>
      )}
    </>
  );

  if (insidePersistentFrame) {
    return shellInterior;
  }

  return (
    <PersistentInstallerWindow transitionDirection={transitionDirection}>
      {shellInterior}
    </PersistentInstallerWindow>
  );
}

interface SectionHeadingProps {
  title: string;
  description: string;
  leadingIcon?: React.ReactNode;
}

export function SectionHeading({ title, description, leadingIcon }: SectionHeadingProps) {
  return (
    <div className="mb-2 stagger-1">
      <div className="flex items-center gap-2.5">
        {leadingIcon}
        <h1 className="text-[21px] sm:text-[23px] font-bold tracking-[-0.015em] text-white leading-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]">
          {title}
        </h1>
      </div>
      <p className="mt-0.5 text-[13px] text-[#EAF3F5] leading-[1.38] max-w-[565px] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
        {description}
      </p>
    </div>
  );
}

interface PreferenceSummaryListProps {
  preferences: InstallationPreferences;
  legalConsent?: LegalConsentState;
  heading?: string;
}

export function PreferenceSummaryList({
  preferences,
  legalConsent,
  heading,
}: PreferenceSummaryListProps) {
  const safePath =
    preferences?.installationPath?.trim() || 'C:\\Program Files\\DYNIX TRACE';

  const rows: {
    label: string;
    value: string;
    isMono: boolean;
    isEnabled: boolean | null;
  }[] = [
    { label: 'Application', value: 'DYNIX TRACE', isMono: false, isEnabled: null },
    { label: 'Installation Location', value: safePath, isMono: true, isEnabled: null },
    {
      label: 'Desktop Shortcut',
      value: preferences?.desktopShortcut ? 'Enabled' : 'Disabled',
      isMono: false,
      isEnabled: Boolean(preferences?.desktopShortcut),
    },
    {
      label: 'Start Menu Shortcut',
      value: preferences?.startMenuShortcut ? 'Enabled' : 'Disabled',
      isMono: false,
      isEnabled: Boolean(preferences?.startMenuShortcut),
    },
    {
      label: 'Start with Windows',
      value: preferences?.startWithWindows ? 'Enabled' : 'Disabled',
      isMono: false,
      isEnabled: Boolean(preferences?.startWithWindows),
    },
  ];

  if (legalConsent) {
    rows.push({
      label: 'Legal & Privacy Consent',
      value:
        legalConsent.termsAndLicenseAccepted && legalConsent.privacyPolicyRead
          ? `Accepted (v${legalConsent.documentSuiteVersion} · Session Only)`
          : 'Pending',
      isMono: false,
      isEnabled: Boolean(
        legalConsent.termsAndLicenseAccepted && legalConsent.privacyPolicyRead
      ),
    });
    rows.push({
      label: 'Optional AI Analysis Consent',
      value: legalConsent.optionalAiConsentAccepted
        ? 'Opted In (Disclosed Provider)'
        : 'Not Enabled (Local Deterministic Mode)',
      isMono: false,
      isEnabled: Boolean(legalConsent.optionalAiConsentAccepted),
    });
  }

  return (
    <section aria-label={heading || 'Installation Details'} className="w-full stagger-3">
      {heading && (
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#E4EEF1] mb-1.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]">
          {heading}
        </h2>
      )}
      <div className="glass-inset rounded-[10px] divide-y divide-white/[0.18]">
        {rows.map((row) => (
          <div
            key={row.label}
            className="px-3.5 py-1.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-6"
          >
            <span className="text-[12px] text-[#EAF3F5] shrink-0">{row.label}</span>
            <span
              className={`text-[12px] sm:text-right break-all ${
                row.isMono
                  ? 'font-mono tabular-nums text-[11.5px] text-[#8CF5E5]'
                  : row.isEnabled === true
                  ? 'font-semibold text-[#6EE7B7]'
                  : row.isEnabled === false
                  ? 'font-medium text-white/75'
                  : 'font-semibold text-white'
              }`}
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
