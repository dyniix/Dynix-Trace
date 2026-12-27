import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type SVGProps,
} from "react";
import { AnimatePresence, motion, useInView, type Variants } from "motion/react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  PartyPopper,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isPerfLite } from "@/lib/device-perf";
import { BRAND } from "@/data";
import Loader from "@/components/ui/loader";
import { Monogram, MonogramDefs } from "@/components/ui/monogram";
import {
  AuthApiError,
  fetchProviders,
  loginWithPassword,
  oauthStartUrl,
  registerAccount,
  requestPasswordReset,
  submitPasswordReset,
  type ProvidersStatus,
  type SessionUser,
} from "@/lib/auth-api";

/**
 * Phase 5 — the Google sign-in / sign-up screen.
 *
 * The layout, the glass inputs, the floating gradient background and the
 * three-step flow follow the reference design. It is rebuilt on the project's
 * own stack instead of being copied verbatim:
 *
 * - the project's `motion/react` instead of a second animation runtime;
 * - `lucide-react` (already a dependency) for the icons;
 * - a DOM confetti burst instead of a canvas library;
 * - the project's own dark tokens instead of shadcn CSS variables;
 * - the DYNIX monogram and brand instead of the placeholder logo.
 *
 * The Google and GitHub buttons are the visible entry points of the sign-in
 * flow. The real identity provider round trip lands in the next phase; until
 * then the session is kept locally and the interface says so.
 */

/* -------------------------------------------------------------------------- */
/*  Blur fade — the entrance of every block                                     */
/* -------------------------------------------------------------------------- */

type InViewMargin = "-50px";

function BlurFade({
  children,
  className,
  variant,
  duration = 0.4,
  delay = 0,
  yOffset = 6,
  inView = true,
  inViewMargin = "-50px",
  blur = "6px",
}: {
  children: ReactNode;
  className?: string;
  variant?: { hidden: { y: number }; visible: { y: number } };
  duration?: number;
  delay?: number;
  yOffset?: number;
  inView?: boolean;
  inViewMargin?: InViewMargin;
  blur?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inViewResult = useInView(ref, { once: true, margin: inViewMargin });
  const isInView = !inView || inViewResult;
  const defaultVariants: Variants = {
    hidden: { y: yOffset, opacity: 0, filter: `blur(${blur})` },
    visible: { y: 0, opacity: 1, filter: "blur(0px)" },
  };
  const combinedVariants = variant ?? defaultVariants;
  return (
    <motion.div
      ref={ref}
      initial="hidden"
      animate={isInView ? "visible" : "hidden"}
      exit="hidden"
      variants={combinedVariants}
      transition={{ delay: 0.04 + delay, duration, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Glass button                                                               */
/* -------------------------------------------------------------------------- */

const GLASS_BUTTON_SIZES = {
  default: { button: "text-base font-medium", text: "px-6 py-3.5" },
  sm: { button: "text-sm font-medium", text: "px-4 py-2" },
  lg: { button: "text-lg font-medium", text: "px-8 py-4" },
  icon: { button: "h-10 w-10", text: "flex h-10 w-10 items-center justify-center" },
} as const;

type GlassButtonSize = keyof typeof GLASS_BUTTON_SIZES;

function GlassButton({
  children,
  className,
  contentClassName,
  size = "default",
  type = "button",
  onClick,
  ariaLabel,
}: {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  size?: GlassButtonSize;
  type?: "button" | "submit";
  onClick?: () => void;
  ariaLabel?: string;
}) {
  const handleWrapperClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const button = event.currentTarget.querySelector("button");
    if (button && event.target !== button) button.click();
  };
  const sizes = GLASS_BUTTON_SIZES[size];
  return (
    <div
      className={cn("glass-button-wrap cursor-pointer rounded-full relative", className)}
      onClick={handleWrapperClick}
    >
      <button
        type={type}
        aria-label={ariaLabel}
        onClick={onClick}
        className={cn(
          "glass-button relative z-10 inline-flex items-center justify-center",
          "isolate all-unset cursor-pointer rounded-full transition-all",
          sizes.button,
        )}
      >
        <span className={cn("glass-button-text relative block select-none tracking-tighter", sizes.text, contentClassName)}>
          {children}
        </span>
      </button>
      <div className="glass-button-shadow rounded-full pointer-events-none" />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  The floating gradient background                                           */
/* -------------------------------------------------------------------------- */

function GradientBackgroundComp() {
  // Lite tier: four large feGaussianBlur layers animated forever are the most
  // expensive thing on the sign-in screen. A static CSS gradient gives the
  // same mood with no SVG filter rasterisation.
  if (isPerfLite()) {
    return (
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 55% at 22% 78%, rgba(249,115,22,0.28), transparent 70%), radial-gradient(55% 50% at 78% 22%, rgba(99,102,241,0.3), transparent 70%), radial-gradient(40% 40% at 82% 74%, rgba(225,29,72,0.2), transparent 70%), #000",
        }}
      />
    );
  }
  return (
    <svg
      width="100%"
      height="100%"
      viewBox="0 0 800 600"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="xMidYMid slice"
      className="absolute top-0 left-0 w-full h-full"
      aria-hidden
    >
      <defs>
        <linearGradient id="dynix-auth-grad1" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f97316" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#fb923c" stopOpacity="0.6" />
        </linearGradient>
        <linearGradient id="dynix-auth-grad2" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.9" />
          <stop offset="50%" stopColor="#6366f1" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.6" />
        </linearGradient>
        <radialGradient id="dynix-auth-grad3" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#e11d48" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.4" />
        </radialGradient>
        <filter id="dynix-auth-blur1" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="35" />
        </filter>
        <filter id="dynix-auth-blur2" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="25" />
        </filter>
        <filter id="dynix-auth-blur3" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="45" />
        </filter>
      </defs>
      <g style={{ animation: "float1 20s ease-in-out infinite", willChange: "transform" }}>
        <ellipse
          cx="200"
          cy="500"
          rx="250"
          ry="180"
          fill="url(#dynix-auth-grad1)"
          filter="url(#dynix-auth-blur1)"
          transform="rotate(-30 200 500)"
        />
        <rect
          x="500"
          y="100"
          width="300"
          height="250"
          rx="80"
          fill="url(#dynix-auth-grad2)"
          filter="url(#dynix-auth-blur2)"
          transform="rotate(15 650 225)"
        />
      </g>
      <g style={{ animation: "float2 25s ease-in-out infinite", willChange: "transform" }}>
        <circle cx="650" cy="450" r="150" fill="url(#dynix-auth-grad3)" filter="url(#dynix-auth-blur3)" opacity="0.6" />
        <ellipse cx="50" cy="150" rx="180" ry="120" fill="#4f46e5" filter="url(#dynix-auth-blur2)" opacity="0.32" />
      </g>
    </svg>
  );
}

// Memoised: typing in the form must never re-rasterise the large blurred SVG.
const GradientBackground = memo(GradientBackgroundComp);

/**
 * The vignette of the reference: it keeps the corners dark so the form stays
 * the brightest thing on the screen.
 */
function AuthVignetteComp() {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-[1]"
      style={{
        background:
          "radial-gradient(78% 62% at 50% 46%, transparent 26%, rgba(0, 0, 0, 0.62) 78%, rgba(0, 0, 0, 0.9) 100%), linear-gradient(180deg, rgba(0, 0, 0, 0.55) 0%, transparent 26%, transparent 66%, rgba(0, 0, 0, 0.72) 100%)",
      }}
      aria-hidden
    />
  );
}

const AuthVignette = memo(AuthVignetteComp);

/* -------------------------------------------------------------------------- */
/*  Brand marks                                                                 */
/* -------------------------------------------------------------------------- */

function GoogleIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" className="w-6 h-6" aria-hidden>
      <g fillRule="evenodd" fill="none">
        <g fillRule="nonzero" transform="translate(3, 2)">
          <path
            fill="#4285F4"
            d="M57.8123233,30.1515267 C57.8123233,27.7263183 57.6155321,25.9565533 57.1896408,24.1212666 L29.4960833,24.1212666 L29.4960833,35.0674653 L45.7515771,35.0674653 C45.4239683,37.7877475 43.6542033,41.8844383 39.7213169,44.6372555 L39.6661883,45.0037254 L48.4223791,51.7870338 L49.0290201,51.8475849 C54.6004021,46.7020943 57.8123233,39.1313952 57.8123233,30.1515267"
          />
          <path
            fill="#34A853"
            d="M29.4960833,58.9921667 C37.4599129,58.9921667 44.1456164,56.3701671 49.0290201,51.8475849 L39.7213169,44.6372555 C37.2305867,46.3742596 33.887622,47.5868638 29.4960833,47.5868638 C21.6960582,47.5868638 15.0758763,42.4415991 12.7159637,35.3297782 L12.3700541,35.3591501 L3.26524241,42.4054492 L3.14617358,42.736447 C7.9965904,52.3717589 17.959737,58.9921667 29.4960833,58.9921667"
          />
          <path
            fill="#FBBC05"
            d="M12.7159637,35.3297782 C12.0932812,33.4944915 11.7329116,31.5279353 11.7329116,29.4960833 C11.7329116,27.4640054 12.0932812,25.4976752 12.6832029,23.6623884 L12.6667095,23.2715173 L3.44779955,16.1120237 L3.14617358,16.2554937 C1.14708246,20.2539019 0,24.7439491 0,29.4960833 C0,34.2482175 1.14708246,38.7380388 3.14617358,42.736447 L12.7159637,35.3297782"
          />
          <path
            fill="#EB4335"
            d="M29.4960833,11.4050769 C35.0347044,11.4050769 38.7707997,13.7975244 40.9011602,15.7968415 L49.2255853,7.66898166 C44.1130815,2.91684746 37.4599129,0 29.4960833,0 C17.959737,0 7.9965904,6.62018183 3.14617358,16.2554937 L12.6832029,23.6623884 C15.0758763,16.5505675 21.6960582,11.4050769 29.4960833,11.4050769"
          />
        </g>
      </g>
    </svg>
  );
}

function GitHubIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" className="w-6 h-6" aria-hidden>
      <path
        fill="currentColor"
        d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"
      />
    </svg>
  );
}

function BrandLogo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="rounded-md bg-cyan-400/15 p-1.5 ring-1 ring-cyan-300/25">
        <Monogram className="h-4 w-4" />
      </div>
      <h1 className="text-base font-bold text-white">{BRAND}</h1>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  The confetti — a DOM burst, no canvas library                             */
/* -------------------------------------------------------------------------- */

const CONFETTI_COLORS = ["#22d3ee", "#f97316", "#a78bfa", "#f43f5e", "#facc15", "#ffffff"];

function ConfettiBurst({ fire }: { fire: number }) {
  const particles = useMemo(
    () =>
      Array.from({ length: 72 }, (_, index) => {
        const side = index % 2 === 0 ? -1 : 1;
        const angle = (25 + Math.random() * 35) * (Math.PI / 180);
        const speed = 420 + Math.random() * 320;
        return {
          id: `${fire}-${index}`,
          color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
          x: side > 0 ? 100 : 0,
          y: 100,
          dx: side * Math.cos(angle) * speed,
          dy: -Math.sin(angle) * speed,
          rotate: (Math.random() - 0.5) * 900,
          size: 5 + Math.random() * 6,
          delay: Math.random() * 0.12,
        };
      }),
    [fire],
  );

  return (
    <div className="fixed inset-0 z-[999] pointer-events-none overflow-hidden" aria-hidden>
      {particles.map((particle) => (
        <motion.span
          key={particle.id}
          className="absolute block rounded-[1px]"
          style={{
            left: `${particle.x}%`,
            top: `${particle.y}%`,
            width: particle.size,
            height: particle.size * 1.8,
            backgroundColor: particle.color,
          }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 1 }}
          animate={{
            x: particle.dx,
            y: particle.dy,
            opacity: [1, 1, 0],
            rotate: particle.rotate,
            scale: [1, 1, 0.6],
          }}
          transition={{
            duration: 2.4 + Math.random() * 0.8,
            delay: particle.delay,
            ease: "easeOut",
          }}
        />
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  The screen                                                                  */
/* -------------------------------------------------------------------------- */

const SIGN_IN_LOADING_MS = 1800;
const SIGN_IN_SUCCESS_MS = 2200;

type AuthStep = "email" | "password" | "confirmPassword" | "resetPassword";
type AuthMode = "signup" | "signin";
type ModalStatus = "closed" | "loading" | "error" | "success";

function loadingCopy(mode: AuthMode, step: AuthStep): { title: string; subtitle: string } {
  if (step === "resetPassword") {
    return {
      title: "Updating your password...",
      subtitle: "Please wait while we secure your account.",
    };
  }
  if (mode === "signin") {
    return {
      title: "Signing you in...",
      subtitle: "Restoring your session.",
    };
  }
  return {
    title: "Configuring your account...",
    subtitle: "Please wait while we prepare everything for you.",
  };
}

function successMessage(mode: AuthMode): string {
  return mode === "signin" ? "Welcome Back!" : "Welcome Aboard!";
}

function errorMessage(error: unknown): string {
  if (error instanceof AuthApiError) return error.message;
  return "Something went wrong. Try again.";
}

/**
 * Phase 6E - the sign-in screen now talks to the backend.
 *
 * The reference layout is unchanged. The local steps drive
 * `POST /api/auth/register` and `POST /api/auth/login`, the Google and GitHub
 * buttons start the real OAuth round trip, and the password-reset links
 * handed out by email land back here. No authentication state is kept in the
 * browser: the session is the HttpOnly cookie set by the server.
 */
export default function SignUp({
  onAuthenticated,
  initialNotice = null,
  oauthUser = null,
}: {
  onAuthenticated: (user: SessionUser) => void;
  initialNotice?: string | null;
  oauthUser?: SessionUser | null;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [authStep, setAuthStep] = useState<AuthStep>("email");
  const [mode, setMode] = useState<AuthMode>("signup");
  const [modalStatus, setModalStatus] = useState<ModalStatus>("closed");
  const [modalErrorMessage, setModalErrorMessage] = useState("");
  const [confettiFire, setConfettiFire] = useState(0);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const [providers, setProviders] = useState<ProvidersStatus | null>(null);
  const [providersUnavailable, setProvidersUnavailable] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [welcomeSequence, setWelcomeSequence] = useState(0);
  const authenticatedUser = useRef<SessionUser | null>(null);

  const isEmailValid = /\S+@\S+\.\S+/.test(email);
  const isPasswordValid = password.length >= 8;
  const isConfirmPasswordValid = confirmPassword.length >= 8;
  const loading = loadingCopy(mode, authStep);

  const passwordInputRef = useRef<HTMLInputElement>(null);
  const confirmPasswordInputRef = useRef<HTMLInputElement>(null);

  // Every timer of the screen is owned by the component: a step change or an
  // unmount must never leave a callback behind.
  const timers = useRef<number[]>([]);
  const schedule = useCallback((fn: () => void, delay: number) => {
    const timer = window.setTimeout(fn, delay);
    timers.current.push(timer);
    return timer;
  }, []);
  useEffect(() => {
    const owned = timers.current;
    return () => {
      owned.forEach((timer) => window.clearTimeout(timer));
      owned.length = 0;
    };
  }, []);

  /**
   * Every successful authentication path - password or OAuth - enters the
   * same loading sequence before the application is revealed. The network
   * request may finish instantly, but the hand-off must not: a consistent
   * transition makes it clear that the session is being prepared.
   */
  const beginSignIn = useCallback((user: SessionUser, nextMode: AuthMode) => {
    authenticatedUser.current = user;
    setMode(nextMode);
    setAuthStep("email");
    setNotice(null);
    setBusy(true);
    setModalStatus("loading");
    setWelcomeSequence((sequence) => sequence + 1);
  }, []);

  // Which providers this server can actually complete, and whether its email
  // delivery is configured. The buttons report the truth instead of pretending.
  useEffect(() => {
    let alive = true;
    fetchProviders()
      .then((status) => {
        if (alive) setProviders(status);
      })
      .catch(() => {
        if (alive) setProvidersUnavailable(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Password-reset links arrive as `#reset/<token>`.
  useEffect(() => {
    const hash = window.location.hash;
    const reset = /^#reset\/(.+)$/.exec(hash);
    if (reset === null) return;
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    setResetToken(decodeURIComponent(reset[1]));
    setAuthStep("resetPassword");
  }, []);

  // A successful OAuth return arrives with the session already established.
  // It enters the same loading sequence as password authentication.
  useEffect(() => {
    if (oauthUser === null) return;
    beginSignIn(oauthUser, "signin");
  }, [oauthUser, beginSignIn]);

  // The loading sequence has a deliberate minimum duration for every method,
  // then hands over to the existing success celebration.
  useEffect(() => {
    if (welcomeSequence === 0 || modalStatus !== "loading") return;
    const timer = window.setTimeout(() => {
      setBusy(false);
      setConfettiFire((fire) => fire + 1);
      setModalStatus("success");
    }, SIGN_IN_LOADING_MS);
    return () => window.clearTimeout(timer);
  }, [welcomeSequence, modalStatus]);

  const closeModal = () => {
    setModalStatus("closed");
    setModalErrorMessage("");
  };

  const continueToApp = () => {
    const user = authenticatedUser.current;
    if (user === null) return;
    closeModal();
    onAuthenticated(user);
  };

  const submitCredentials = async () => {
    setBusy(true);
    setNotice(null);
    setModalStatus("loading");
    try {
      if (mode === "signup") {
        await registerAccount(email, password);
      }
      const user = await loginWithPassword(email, password);
      beginSignIn(user, mode);
    } catch (error) {
      if (error instanceof AuthApiError) {
        if (error.code === "REGISTRATION_UNAVAILABLE") {
          setMode("signin");
          setNotice("This email address cannot be used for a new account. Sign in instead.");
        }
      }
      setModalErrorMessage(errorMessage(error));
      setModalStatus("error");
      setBusy(false);
    }
  };

  const submitReset = async () => {
    if (resetToken === null) return;
    if (password !== confirmPassword) {
      setModalErrorMessage("Passwords do not match!");
      setModalStatus("error");
      return;
    }
    setBusy(true);
    setModalStatus("loading");
    try {
      await submitPasswordReset(resetToken, password);
      setResetToken(null);
      setPassword("");
      setConfirmPassword("");
      setMode("signin");
      setAuthStep("email");
      closeModal();
      setNotice("Password updated. Sign in with your new password.");
    } catch (error) {
      setModalErrorMessage(errorMessage(error));
      setModalStatus("error");
    } finally {
      setBusy(false);
    }
  };

  const handleFinalSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (modalStatus !== "closed" || busy) return;
    if (authStep === "resetPassword") {
      void submitReset();
      return;
    }
    if (authStep !== "confirmPassword") return;
    if (password !== confirmPassword) {
      setModalErrorMessage("Passwords do not match!");
      setModalStatus("error");
      return;
    }
    void submitCredentials();
  };

  const handleProgressStep = () => {
    if (busy || modalStatus !== "closed") return;
    if (authStep === "email") {
      if (isEmailValid) setAuthStep("password");
      return;
    }
    if (authStep === "password") {
      if (!isPasswordValid) return;
      if (mode === "signin") {
        void submitCredentials();
        return;
      }
      setAuthStep("confirmPassword");
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (authStep === "confirmPassword") {
      handleFinalSubmit(event as unknown as FormEvent);
      return;
    }
    if (authStep === "resetPassword") return;
    handleProgressStep();
  };

  const handleForgotPassword = async () => {
    if (!isEmailValid || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await requestPasswordReset(email);
      setNotice(
        result.emailDelivered
          ? "If an account exists for that address, a reset link is on its way."
          : "If an account exists for that address, a reset link would be sent — but this server has no email delivery configured.",
      );
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const startOAuth = (provider: "google" | "github") => {
    if (providersUnavailable) {
      setNotice(
        "The authentication service is not reachable. Start the DYNIX TRACE backend and try again.",
      );
      return;
    }
    if (providers !== null && !providers[provider]) {
      setNotice(
        `${provider === "google" ? "Google" : "GitHub"} sign-in is not configured on this server.`,
      );
      return;
    }
    window.location.assign(oauthStartUrl(provider));
  };

  const toggleMode = () => {
    setMode((current) => (current === "signup" ? "signin" : "signup"));
    setPassword("");
    setConfirmPassword("");
    setNotice(null);
  };

  const handleGoBack = () => {
    if (authStep === "resetPassword") {
      setResetToken(null);
      setPassword("");
      setConfirmPassword("");
      setAuthStep("email");
      return;
    }
    if (authStep === "confirmPassword") {
      setAuthStep("password");
      setConfirmPassword("");
    } else if (authStep === "password") setAuthStep("email");
  };

  useEffect(() => {
    if (authStep === "password" || authStep === "resetPassword") {
      schedule(() => passwordInputRef.current?.focus(), 350);
    } else if (authStep === "confirmPassword") {
      schedule(() => confirmPasswordInputRef.current?.focus(), 350);
    }
  }, [authStep, schedule]);

  // The success state hands the session over on its own: the user does not
  // have to press a second button to enter the application.
  useEffect(() => {
    if (modalStatus !== "success") return;
    const timer = window.setTimeout(() => {
      const user = authenticatedUser.current;
      if (user === null) return;
      setModalStatus("closed");
      setModalErrorMessage("");
      onAuthenticated(user);
    }, SIGN_IN_SUCCESS_MS);
    return () => window.clearTimeout(timer);
  }, [modalStatus, onAuthenticated]);

  const Modal = () => (
    <AnimatePresence>
      {modalStatus !== "closed" && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-live="polite"
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            className="relative w-full max-w-sm mx-2 flex flex-col items-center gap-4 rounded-2xl border border-white/12 bg-white/[0.06] p-8 backdrop-blur-xl"
            data-testid="sign-up-modal"
          >
            {modalStatus === "error" && (
              <>
                <AlertCircle className="w-12 h-12 text-red-300/90" />
                <p className="text-lg font-medium text-white">{modalErrorMessage}</p>
                <GlassButton onClick={closeModal} size="sm" className="mt-4">
                  Try Again
                </GlassButton>
              </>
            )}
            {modalStatus === "loading" && (
              <Loader
                title={loading.title}
                subtitle={loading.subtitle}
                className="gap-6 p-0"
                data-testid="auth-loader"
              />
            )}
            {modalStatus === "success" && (
              <div className="flex flex-col items-center gap-4" data-testid="sign-up-success">
                <PartyPopper className="w-12 h-12 text-emerald-300/90" />
                <p className="text-lg font-medium text-white">{successMessage(mode)}</p>
                <GlassButton onClick={continueToApp} size="sm" className="mt-2">
                  Enter {BRAND}
                </GlassButton>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div className="bg-black min-h-dvh w-full flex flex-col overflow-x-hidden">
      <MonogramDefs />
      <style>{`
        @keyframes float1 { 0% { transform: translate(0, 0); } 50% { transform: translate(-10px, 10px); } 100% { transform: translate(0, 0); } }
        @keyframes float2 { 0% { transform: translate(0, 0); } 50% { transform: translate(10px, -10px); } 100% { transform: translate(0, 0); } }
        input[type="password"]::-ms-reveal, input[type="password"]::-ms-clear { display: none !important; }
        input[type="password"]::-webkit-credentials-auto-fill-button, input[type="password"]::-webkit-strong-password-auto-fill-button { display: none !important; }
        input:-webkit-autofill, input:-webkit-autofill:hover, input:-webkit-autofill:focus, input:-webkit-autofill:active { -webkit-box-shadow: 0 0 0 30px transparent inset !important; -webkit-text-fill-color: #fff !important; background-color: transparent !important; background-clip: content-box !important; transition: background-color 5000s ease-in-out 0s !important; color: #fff !important; caret-color: #fff !important; }
        input:autofill { background-color: transparent !important; background-clip: content-box !important; -webkit-text-fill-color: #fff !important; caret-color: #fff !important; }
        input:-internal-autofill-selected { background-image: none !important; color: #fff !important; }
      `}</style>

      {confettiFire > 0 && <ConfettiBurst fire={confettiFire} />}
      <Modal />

      <div className={cn("fixed top-4 left-4 z-20 flex items-center gap-2", "md:left-1/2 md:-translate-x-1/2")}>
        <BrandLogo />
      </div>

      <div className={cn("flex w-full flex-1 h-full items-center justify-center", "relative overflow-x-hidden py-20 sm:py-16")}>
        <div className="absolute inset-0 z-0">
          <GradientBackground />
        </div>
        <AuthVignette />
        <fieldset
          disabled={modalStatus !== "closed"}
          className="relative z-10 flex flex-col items-center justify-center gap-8 w-[332px] max-w-[calc(100vw-1rem)] mx-auto p-4 min-h-[440px]"
        >
          <AnimatePresence mode="popLayout">
            {authStep === "email" && (
              <motion.div
                key="email-content"
                initial={{ y: 6, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
                className="w-full flex flex-col items-center gap-4"
              >
                <BlurFade delay={0.1} className="w-full">
                  <div className="text-center">
                    <p className="font-display font-light text-[clamp(1.75rem,7vw,3.5rem)] tracking-tight text-balance text-white sm:whitespace-nowrap">
                      {mode === "signup" ? "Get started with Us" : "Welcome back"}
                    </p>
                  </div>
                </BlurFade>
                <BlurFade delay={0.2}>
                  <p className="text-sm font-medium text-white/55">Continue with</p>
                </BlurFade>
                <BlurFade delay={0.3}>
                  <div className="flex items-center justify-center gap-4 w-full">
                    <GlassButton
                      contentClassName="flex items-center justify-center gap-2"
                      size="sm"
                      onClick={() => startOAuth("google")}
                    >
                      <GoogleIcon />
                      <span className="font-semibold text-white">Google</span>
                    </GlassButton>
                    <GlassButton
                      contentClassName="flex items-center justify-center gap-2"
                      size="sm"
                      onClick={() => startOAuth("github")}
                    >
                      <GitHubIcon />
                      <span className="font-semibold text-white">GitHub</span>
                    </GlassButton>
                  </div>
                </BlurFade>
                <BlurFade delay={0.4} className="w-full max-w-[300px]">
                  <div className="flex items-center w-full gap-2 py-2">
                    <hr className="w-full border-white/12" />
                    <span className="text-xs font-semibold text-white/45">OR</span>
                    <hr className="w-full border-white/12" />
                  </div>
                </BlurFade>
              </motion.div>
            )}

            {authStep === "password" && (
              <motion.div
                key="password-title"
                initial={{ y: 6, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
                className="w-full flex flex-col items-center text-center gap-4"
              >
                <BlurFade delay={0} className="w-full">
                  <div className="text-center">
                    <p className="font-display font-light text-[clamp(1.75rem,7vw,3.5rem)] tracking-tight text-balance text-white sm:whitespace-nowrap">
                      {mode === "signin" ? "Enter your password" : "Create your password"}
                    </p>
                  </div>
                </BlurFade>
                <BlurFade delay={0.25}>
                  <p className="text-sm font-medium text-white/55">
                    {mode === "signin"
                      ? "Enter the password for this account."
                      : "Your password must be at least 8 characters long."}
                  </p>
                </BlurFade>
              </motion.div>
            )}

            {authStep === "confirmPassword" && (
              <motion.div
                key="confirm-title"
                initial={{ y: 6, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
                className="w-full flex flex-col items-center text-center gap-4"
              >
                <BlurFade delay={0} className="w-full">
                  <div className="text-center">
                    <p className="font-display font-light text-[clamp(1.75rem,7vw,3.5rem)] tracking-tight text-balance text-white sm:whitespace-nowrap">
                      One Last Step
                    </p>
                  </div>
                </BlurFade>
                <BlurFade delay={0.25}>
                  <p className="text-sm font-medium text-white/55">Confirm your password to continue</p>
                </BlurFade>
              </motion.div>
            )}

            {authStep === "resetPassword" && (
              <motion.div
                key="reset-title"
                initial={{ y: 6, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
                className="w-full flex flex-col items-center text-center gap-4"
              >
                <BlurFade delay={0} className="w-full">
                  <div className="text-center">
                    <p className="font-display font-light text-[clamp(1.75rem,7vw,3.5rem)] tracking-tight text-balance text-white sm:whitespace-nowrap">
                      Set a new password
                    </p>
                  </div>
                </BlurFade>
                <BlurFade delay={0.25}>
                  <p className="text-sm font-medium text-white/55">
                    Your password must be at least 8 characters long.
                  </p>
                </BlurFade>
              </motion.div>
            )}
          </AnimatePresence>

          <form onSubmit={handleFinalSubmit} className="w-full max-w-[300px] space-y-6">
            <AnimatePresence mode="popLayout">
              {authStep !== "confirmPassword" && (
                <motion.div
                  key="email-password-fields"
                  exit={{ opacity: 0, filter: "blur(4px)" }}
                  transition={{ duration: 0.3, ease: "easeOut" }}
                  className="w-full space-y-6"
                >
                  {authStep !== "resetPassword" && (
                  <BlurFade delay={authStep === "email" ? 0.5 : 0} inView className="w-full">
                    <div className="relative w-full">
                      <AnimatePresence>
                        {authStep === "password" && (
                          <motion.div
                            initial={{ y: -10, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            transition={{ duration: 0.3, delay: 0.4 }}
                            className="absolute -top-6 left-4 z-10"
                          >
                            <label className="text-xs text-white/55 font-semibold">Email</label>
                          </motion.div>
                        )}
                      </AnimatePresence>
                      <div className="glass-input-wrap w-full">
                        <div className="glass-input">
                          <span className="glass-input-text-area" />
                          <div className="relative z-10 flex-shrink-0 flex items-center justify-center w-10 pl-2">
                            <Mail className="h-5 w-5 text-white/80 flex-shrink-0" aria-hidden />
                          </div>
                          <input
                            type="email"
                            placeholder="Email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            onKeyDown={handleKeyDown}
                            className="relative z-10 h-full w-0 flex-grow bg-transparent text-white placeholder:text-white/60 focus:outline-none transition-[padding-right] duration-300 ease-in-out delay-300"
                            aria-label="Email"
                          />
                          <div className="relative z-10 flex-shrink-0 flex items-center justify-center w-10 pr-1">
                            <GlassButton
                              onClick={handleProgressStep}
                              size="icon"
                              ariaLabel="Continue with email"
                              className={cn(
                                "transition-opacity duration-200",
                                isEmailValid ? "opacity-100" : "opacity-40",
                              )}
                              contentClassName="text-white/80 hover:text-white"
                            >
                              <ArrowRight className="w-5 h-5" />
                            </GlassButton>
                          </div>
                        </div>
                      </div>
                    </div>
                  </BlurFade>
                  )}

                  <AnimatePresence>
                    {(authStep === "password" || authStep === "resetPassword") && (
                      <BlurFade key="password-field" className="w-full">
                        <div className="relative w-full">
                          <AnimatePresence>
                            {password.length > 0 && (
                              <motion.div
                                initial={{ y: -10, opacity: 0 }}
                                animate={{ y: 0, opacity: 1 }}
                                transition={{ duration: 0.3 }}
                                className="absolute -top-6 left-4 z-10"
                              >
                                <label className="text-xs text-white/55 font-semibold">Password</label>
                              </motion.div>
                            )}
                          </AnimatePresence>
                          <div className="glass-input-wrap w-full">
                            <div className="glass-input">
                              <span className="glass-input-text-area" />
                              <div className="relative z-10 flex-shrink-0 flex items-center justify-center w-10 pl-2">
                                {isPasswordValid ? (
                                  <button
                                    type="button"
                                    aria-label="Toggle password visibility"
                                    onClick={() => setShowPassword((current) => !current)}
                                    className="text-white/80 hover:text-white transition-colors p-2 rounded-full"
                                  >
                                    {showPassword ? (
                                      <EyeOff className="w-5 h-5" />
                                    ) : (
                                      <Eye className="w-5 h-5" />
                                    )}
                                  </button>
                                ) : (
                                  <Lock className="h-5 w-5 text-white/80 flex-shrink-0" aria-hidden />
                                )}
                              </div>
                              <input
                                ref={passwordInputRef}
                                type={showPassword ? "text" : "password"}
                                placeholder="Password"
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                onKeyDown={handleKeyDown}
                                className="relative z-10 h-full w-0 flex-grow bg-transparent text-white placeholder:text-white/60 focus:outline-none"
                                aria-label="Password"
                              />
                              <div className="relative z-10 flex-shrink-0 flex items-center justify-center w-10 pr-1">
                                {isPasswordValid && (
                                  <GlassButton
                                    onClick={handleProgressStep}
                                    size="icon"
                                    ariaLabel="Submit password"
                                    contentClassName="text-white/80 hover:text-white"
                                  >
                                    <ArrowRight className="w-5 h-5" />
                                  </GlassButton>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                        <BlurFade inView delay={0.2}>
                          <button
                            type="button"
                            onClick={handleGoBack}
                            className="mt-4 flex items-center gap-2 text-sm text-white/70 hover:text-white transition-colors"
                          >
                            <ArrowLeft className="w-4 h-4" /> Go back
                          </button>
                        </BlurFade>
                      </BlurFade>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {(authStep === "confirmPassword" || authStep === "resetPassword") && (
                <BlurFade key="confirm-password-field" className="w-full">
                  <div className="relative w-full">
                    <AnimatePresence>
                      {confirmPassword.length > 0 && (
                        <motion.div
                          initial={{ y: -10, opacity: 0 }}
                          animate={{ y: 0, opacity: 1 }}
                          transition={{ duration: 0.3 }}
                          className="absolute -top-6 left-4 z-10"
                        >
                          <label className="text-xs text-white/55 font-semibold">Confirm Password</label>
                        </motion.div>
                      )}
                    </AnimatePresence>
                    <div className="glass-input-wrap w-full">
                      <div className="glass-input">
                        <span className="glass-input-text-area" />
                        <div className="relative z-10 flex-shrink-0 flex items-center justify-center w-10 pl-2">
                          {isConfirmPasswordValid ? (
                            <button
                              type="button"
                              aria-label="Toggle confirm password visibility"
                              onClick={() => setShowConfirmPassword((current) => !current)}
                              className="text-white/80 hover:text-white transition-colors p-2 rounded-full"
                            >
                              {showConfirmPassword ? (
                                <EyeOff className="w-5 h-5" />
                              ) : (
                                <Eye className="w-5 h-5" />
                              )}
                            </button>
                          ) : (
                            <Lock className="h-5 w-5 text-white/80 flex-shrink-0" aria-hidden />
                          )}
                        </div>
                        <input
                          ref={confirmPasswordInputRef}
                          type={showConfirmPassword ? "text" : "password"}
                          placeholder="Confirm Password"
                          value={confirmPassword}
                          onChange={(event) => setConfirmPassword(event.target.value)}
                          className="relative z-10 h-full w-0 flex-grow bg-transparent text-white placeholder:text-white/60 focus:outline-none"
                          aria-label="Confirm Password"
                        />
                        <div className="relative z-10 flex-shrink-0 flex items-center justify-center w-10 pr-1">
                          {isConfirmPasswordValid && (
                            <GlassButton
                              type="submit"
                              size="icon"
                              ariaLabel={authStep === "resetPassword" ? "Update password" : "Finish sign-up"}
                              contentClassName="text-white/80 hover:text-white"
                            >
                              <ArrowRight className="w-5 h-5" />
                            </GlassButton>
                          )}
                        </div>
                      </div>
                    </div>
                    <BlurFade inView delay={0.2}>
                      <button
                        type="button"
                        onClick={handleGoBack}
                        className="mt-4 flex items-center gap-2 text-sm text-white/70 hover:text-white transition-colors"
                      >
                        <ArrowLeft className="w-4 h-4" /> Go back
                      </button>
                    </BlurFade>
                  </div>
                </BlurFade>
              )}
            </AnimatePresence>
          </form>

          {notice !== null && (
            <p
              data-testid="auth-notice"
              aria-live="polite"
              className="w-full max-w-[300px] text-center text-sm font-medium text-white/70"
            >
              {notice}
            </p>
          )}

          <div className="flex flex-col items-center gap-3">
            {authStep === "email" && (
              <button
                type="button"
                onClick={toggleMode}
                className="text-sm text-white/70 hover:text-white transition-colors"
              >
                {mode === "signup"
                  ? "Already have an account? Sign in"
                  : "New here? Create an account"}
              </button>
            )}
            {mode === "signin" && authStep === "password" && (
              <button
                type="button"
                onClick={() => void handleForgotPassword()}
                className="text-sm text-white/70 hover:text-white transition-colors"
              >
                Forgot password?
              </button>
            )}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
