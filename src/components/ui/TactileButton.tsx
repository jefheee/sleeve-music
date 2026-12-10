"use client";

import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type TactileButtonVariant = "primary" | "ghost" | "signal" | "danger";
export type TactileButtonSize = "sm" | "md" | "lg";

export interface TactileButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: TactileButtonVariant;
  size?: TactileButtonSize;
}

const VARIANT_CLASSES: Record<TactileButtonVariant, string> = {
  primary:
    "bg-text-primary text-bg border-text-primary hover:opacity-90",
  ghost:
    "bg-surface text-text-primary border-border hover:border-text-secondary/60 hover:bg-bg",
  signal:
    "bg-signal text-signal-contrast border-signal hover:brightness-105",
  danger:
    "bg-surface text-signal border-signal/50 hover:bg-signal hover:text-signal-contrast hover:border-signal",
};

const SIZE_CLASSES: Record<TactileButtonSize, string> = {
  sm: "min-h-9 px-3 py-1.5 text-xs",
  md: "min-h-11 px-4 py-2 text-sm",
  lg: "min-h-12 px-5 py-2.5 text-sm sm:text-base",
};

export const TactileButton = forwardRef<HTMLButtonElement, TactileButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      type = "button",
      disabled,
      children,
      ...props
    },
    ref,
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        className={cn(
          "hifi-surface-transition inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border font-medium tracking-tight select-none",
          "active:translate-y-[1px] disabled:pointer-events-none disabled:opacity-45",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className,
        )}
        {...props}
      >
        {children}
      </button>
    );
  },
);

TactileButton.displayName = "TactileButton";
