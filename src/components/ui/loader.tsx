import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

interface LoaderProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  subtitle?: string;
  size?: "sm" | "md" | "lg";
}

const SIZE_CONFIG = {
  sm: {
    container: "size-20",
    titleClass: "text-sm font-medium leading-tight",
    subtitleClass: "text-xs leading-relaxed",
    spacing: "space-y-2",
    maxWidth: "max-w-48",
  },
  md: {
    container: "size-32",
    titleClass: "text-base font-medium leading-snug",
    subtitleClass: "text-sm leading-relaxed",
    spacing: "space-y-3",
    maxWidth: "max-w-56",
  },
  lg: {
    container: "size-40",
    titleClass: "text-lg font-semibold leading-tight",
    subtitleClass: "text-base leading-relaxed",
    spacing: "space-y-4",
    maxWidth: "max-w-64",
  },
} as const;

const RINGS = [
  {
    background:
      "conic-gradient(from 0deg, transparent 0deg, rgba(255, 255, 255, 0.95) 90deg, transparent 180deg)",
    mask: "radial-gradient(circle at 50% 50%, transparent 35%, black 37%, black 39%, transparent 41%)",
    opacity: 0.8,
    duration: 3,
    direction: 1,
    easing: "linear",
  },
  {
    background:
      "conic-gradient(from 0deg, transparent 0deg, rgba(255, 255, 255, 0.95) 120deg, rgba(255, 255, 255, 0.45) 240deg, transparent 360deg)",
    mask: "radial-gradient(circle at 50% 50%, transparent 42%, black 44%, black 48%, transparent 50%)",
    opacity: 0.9,
    duration: 2.5,
    direction: 1,
    easing: [0.4, 0, 0.6, 1] as const,
  },
  {
    background:
      "conic-gradient(from 180deg, transparent 0deg, rgba(255, 255, 255, 0.55) 45deg, transparent 90deg)",
    mask: "radial-gradient(circle at 50% 50%, transparent 52%, black 54%, black 56%, transparent 58%)",
    opacity: 0.35,
    duration: 4,
    direction: -1,
    easing: [0.4, 0, 0.6, 1] as const,
  },
  {
    background:
      "conic-gradient(from 270deg, transparent 0deg, rgba(255, 255, 255, 0.4) 20deg, transparent 40deg)",
    mask: "radial-gradient(circle at 50% 50%, transparent 61%, black 62%, black 63%, transparent 64%)",
    opacity: 0.5,
    duration: 3.5,
    direction: 1,
    easing: "linear",
  },
] as const;

export default function Loader({
  title = "Configuring your account...",
  subtitle = "Please wait while we prepare everything for you",
  size = "md",
  className,
  ...props
}: LoaderProps) {
  const config = SIZE_CONFIG[size];
  const reduceMotion = useReducedMotion() ?? false;

  return (
    <div
      className={cn("flex flex-col items-center justify-center gap-8 p-8", className)}
      {...props}
    >
      <motion.div
        animate={reduceMotion ? undefined : { scale: [1, 1.02, 1] }}
        className={cn("relative", config.container)}
        transition={
          reduceMotion
            ? undefined
            : { duration: 4, repeat: Number.POSITIVE_INFINITY, ease: [0.4, 0, 0.6, 1] }
        }
        aria-hidden
      >
        {RINGS.map((ring, index) => (
          <motion.div
            key={index}
            animate={reduceMotion ? undefined : { rotate: [0, 360 * ring.direction] }}
            className="absolute inset-0 rounded-full"
            style={{
              background: ring.background,
              mask: ring.mask,
              WebkitMask: ring.mask,
              opacity: ring.opacity,
            }}
            transition={
              reduceMotion
                ? undefined
                : {
                    duration: ring.duration,
                    repeat: Number.POSITIVE_INFINITY,
                    ease: ring.easing,
                  }
            }
          />
        ))}
      </motion.div>

      <div className={cn("text-center", config.spacing, config.maxWidth)}>
        <motion.h1
          animate={{ opacity: 1, y: 0 }}
          className={cn(
            config.titleClass,
            "font-medium tracking-[-0.02em] text-white/90 antialiased",
          )}
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          transition={reduceMotion ? undefined : { delay: 0.3, duration: 0.7, ease: [0.4, 0, 0.2, 1] }}
        >
          <motion.span
            animate={reduceMotion ? undefined : { opacity: [0.95, 0.72, 0.95] }}
            transition={
              reduceMotion
                ? undefined
                : { duration: 3, repeat: Number.POSITIVE_INFINITY, ease: [0.4, 0, 0.6, 1] }
            }
          >
            {title}
          </motion.span>
        </motion.h1>

        <motion.p
          animate={{ opacity: 1, y: 0 }}
          className={cn(
            config.subtitleClass,
            "font-normal tracking-[-0.01em] text-white/55 antialiased",
          )}
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          transition={reduceMotion ? undefined : { delay: 0.45, duration: 0.7, ease: [0.4, 0, 0.2, 1] }}
        >
          <motion.span
            animate={reduceMotion ? undefined : { opacity: [0.7, 0.45, 0.7] }}
            transition={
              reduceMotion
                ? undefined
                : { duration: 4, repeat: Number.POSITIVE_INFINITY, ease: [0.4, 0, 0.6, 1] }
            }
          >
            {subtitle}
          </motion.span>
        </motion.p>
      </div>
    </div>
  );
}
