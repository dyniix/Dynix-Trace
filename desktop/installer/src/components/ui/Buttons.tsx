import React, { forwardRef } from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
}

export const PrimaryButton = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ children, className = '', disabled, type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        className={`glass-button inline-flex items-center justify-center min-h-[38px] min-w-[106px] px-6 py-2 rounded-[9px] text-[13.5px] font-semibold tracking-[0.01em] whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8CF5E5] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1D2C31] ${
          disabled ? 'cursor-not-allowed' : 'cursor-pointer'
        } ${className}`}
        {...props}
      >
        {children}
      </button>
    );
  }
);
PrimaryButton.displayName = 'PrimaryButton';

export const SecondaryButton = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ children, className = '', disabled, type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        className={`glass-button-secondary inline-flex items-center justify-center min-h-[38px] px-4 py-2 rounded-[9px] text-[13px] font-medium tracking-[0.01em] whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8CF5E5] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1D2C31] ${
          disabled ? 'cursor-not-allowed' : 'cursor-pointer'
        } ${className}`}
        {...props}
      >
        {children}
      </button>
    );
  }
);
SecondaryButton.displayName = 'SecondaryButton';
