import type { Transition, Variants } from "framer-motion";

/**
 * Dry, precision Hi-Fi hardware easing curve.
 * Snappy launch with controlled mechanical settling — zero excessive bounce.
 */
export const HIFI_EASE = [0.22, 1, 0.36, 1] as const;

export const HIFI_SPRING: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 36,
  mass: 0.8,
};

export const CROSSFADE_TRANSITION: Transition = {
  duration: 0.24,
  ease: HIFI_EASE,
};

export const COVER_CROSSFADE_VARIANTS: Variants = {
  initial: {
    opacity: 0,
    scale: 0.98,
  },
  animate: {
    opacity: 1,
    scale: 1,
    transition: {
      duration: 0.28,
      ease: HIFI_EASE,
    },
  },
  exit: {
    opacity: 0,
    scale: 0.985,
    transition: {
      duration: 0.16,
      ease: HIFI_EASE,
    },
  },
};

export const TRACK_STAGE_VARIANTS: Variants = {
  initial: {
    opacity: 0,
    y: 8,
  },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.26,
      ease: HIFI_EASE,
    },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: {
      duration: 0.16,
      ease: HIFI_EASE,
    },
  },
};

export const STAGING_BAR_VARIANTS: Variants = {
  initial: {
    opacity: 0,
    y: 20,
    scale: 0.98,
  },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: HIFI_SPRING,
  },
  exit: {
    opacity: 0,
    y: 16,
    scale: 0.98,
    transition: {
      duration: 0.18,
      ease: HIFI_EASE,
    },
  },
};
