import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import LoadingScreen from "@/components/ui/loading-screen";
import SignUp from "@/components/ui/sign-up";
import { SceneBackground, SceneBoostContext } from "@/components/ui/scene-background";
import { describeAuthError } from "@/lib/auth-api";
import { endSession, fetchSession, type SessionUser } from "@/lib/session";

// Phase 5 — the views are code-split. Their chunks load while the startup
// screen is up, so the first paint is small and the app never blocks on the
// heaviest screens.
const Hero = lazy(() => import("@/components/ui/hero"));
const ConsoleView = lazy(() => import("@/components/console/console-view"));
const EvidenceView = lazy(() => import("@/components/evidence/evidence-view"));
const DocsView = lazy(() => import("@/components/docs/docs-view"));

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

/**
 * Phase 5 — how long the startup screen stays up.
 *
 * The dismissal itself is driven by real signals (the route chunk is loaded
 * and the document fonts are ready); this floor only gives the screen a
 * deliberate, cinematic presence instead of a one-frame flash.
 */
const MIN_BOOT_MS = 2200;

/**
 * Phase 5 — the fallbacks for the boot signals.
 *
 * A boot signal must never be able to trap the user on the splash: a hanging
 * font request (a blocked CDN, a lost connection) or a route chunk that fails
 * to load would otherwise keep the startup screen up forever. Both signals
 * therefore have a deadline, after which the application starts anyway.
 */
const FONTS_TIMEOUT_MS = 1200;
const ROUTE_TIMEOUT_MS = 3000;

/**
 * Phase 6E - the session check must never hold the splash forever either.
 * After this deadline the sign-in screen is shown; the next request reports
 * the real state (including a backend that is not running).
 */
const AUTH_CHECK_TIMEOUT_MS = 4000;

type AuthStatus = "checking" | "authenticated" | "anonymous";

type Route =
  | { view: "hero" }
  | { view: "console" }
  | { view: "evidence"; scanId: string | null }
  | { view: "docs" };

function parseScanId(raw: string): string {
  if (raw.length === 0) return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Reports that the route chunk for the current view has finished loading, so
 * the startup screen can step aside only when the app can actually be shown.
 */
function RouteReady({
  onReady,
  children,
}: {
  onReady: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return <>{children}</>;
}

function routeFromHash(hash: string): Route {
  if (hash === "#console") return { view: "console" };
  if (hash === "#evidence") return { view: "evidence", scanId: null };
  if (hash.startsWith("#evidence/")) {
    const scanId = parseScanId(hash.slice("#evidence/".length));
    return { view: "evidence", scanId: scanId.length === 0 ? null : scanId };
  }
  if (hash.startsWith("#docs/")) {
    // Legacy report links (#docs/<scanId>) now live under #evidence.
    const scanId = parseScanId(hash.slice("#docs/".length));
    return { view: "evidence", scanId: scanId.length === 0 ? null : scanId };
  }
  if (hash === "#docs") return { view: "docs" };
  return { view: "hero" };
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => routeFromHash(window.location.hash));
  const [boost, setBoost] = useState(false);
  // An OAuth return must not replay the startup splash: the sign-in screen
  // owns the transition and plays its own welcome sequence.
  const oauthReturn = useRef(new URLSearchParams(window.location.search).get("auth") === "success");
  const [booting, setBooting] = useState(() => !oauthReturn.current);
  const [fontsReady, setFontsReady] = useState(false);
  const [routeReady, setRouteReady] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatus>("checking");
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [pendingOAuthUser, setPendingOAuthUser] = useState<SessionUser | null>(null);
  const [, setSessionUser] = useState<SessionUser | null>(null);
  const reduced = useReducedMotion() ?? false;
  // The moment the application started, used to measure the cinematic floor.
  const bootStartedAt = useRef(Date.now());

  // Phase 6E: the session lives on the server. The UI asks who it is talking
  // to and trusts only that answer. On an OAuth return the answer is handed to
  // the sign-in screen, which keeps the gate mounted until its welcome
  // sequence has finished.
  useEffect(() => {
    let alive = true;
    let settled = false;
    const deadline = window.setTimeout(() => {
      if (!alive || settled) return;
      settled = true;
      oauthReturn.current = false;
      setPendingOAuthUser(null);
      setAuthStatus("anonymous");
    }, AUTH_CHECK_TIMEOUT_MS);
    const finish = (user: SessionUser | null) => {
      if (!alive || settled) return;
      settled = true;
      window.clearTimeout(deadline);
      setSessionUser(user);
      if (oauthReturn.current && user !== null) {
        oauthReturn.current = false;
        setPendingOAuthUser(user);
        setAuthStatus("anonymous");
        return;
      }
      oauthReturn.current = false;
      setPendingOAuthUser(null);
      setAuthStatus(user === null ? "anonymous" : "authenticated");
    };
    fetchSession()
      .then(finish)
      .catch(() => finish(null));
    return () => {
      alive = false;
      window.clearTimeout(deadline);
    };
  }, []);

  // The OAuth callback returns to the app with a result in the query string.
  // The code is turned into a message and removed from the URL.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errorCode = params.get("auth_error");
    const success = params.get("auth") === "success";
    if (errorCode === null && !success) return;
    if (errorCode !== null) setAuthNotice(describeAuthError(errorCode));
    const url = new URL(window.location.href);
    url.searchParams.delete("auth_error");
    url.searchParams.delete("auth");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  // Phase 5: the startup screen is dismissed once the application has really
  // booted — the route chunk is loaded and the document fonts are ready —
  // never on a fixed delay. Both signals have a deadline, so a hanging
  // request can never keep the splash up forever.
  useEffect(() => {
    let cancelled = false;
    const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
    const deadline = window.setTimeout(() => {
      if (!cancelled) setFontsReady(true);
    }, FONTS_TIMEOUT_MS);
    if (fonts?.ready) {
      fonts.ready.then(
        () => {
          if (!cancelled) setFontsReady(true);
        },
        () => {
          if (!cancelled) setFontsReady(true);
        },
      );
    } else {
      setFontsReady(true);
    }
    return () => {
      cancelled = true;
      window.clearTimeout(deadline);
    };
  }, []);

  // The same deadline for the route chunk: a chunk that cannot be fetched
  // must not leave the user staring at the startup screen.
  useEffect(() => {
    const deadline = window.setTimeout(() => setRouteReady(true), ROUTE_TIMEOUT_MS);
    return () => window.clearTimeout(deadline);
  }, [route]);

  // The screen is dismissed after the real signals arrived, with a short
  // cinematic floor so it never flashes. The floor is measured from the first
  // paint, so a slow signal never extends the wait beyond it.
  useEffect(() => {
    if (!fontsReady || !routeReady || authStatus === "checking") return;
    const elapsed = Date.now() - bootStartedAt.current;
    const timer = window.setTimeout(() => setBooting(false), Math.max(0, MIN_BOOT_MS - elapsed));
    return () => window.clearTimeout(timer);
  }, [fontsReady, routeReady, authStatus]);

  useEffect(() => {
    const onHashChange = () => {
      const next = routeFromHash(window.location.hash);
      window.scrollTo(0, 0);
      setRoute(next);
      setRouteReady(false);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Page-to-page switches animate; picking another scan inside the evidence
  // browser swaps content in place (the glass window stays put).
  const routeKey = route.view;
  const markRouteReady = useCallback(() => setRouteReady(true), []);
  const completeSignIn = useCallback((user: SessionUser) => {
    setSessionUser(user);
    setPendingOAuthUser(null);
    setAuthNotice(null);
    setAuthStatus("authenticated");
  }, []);
  const signOut = useCallback(() => {
    setAuthStatus("anonymous");
    setSessionUser(null);
    setPendingOAuthUser(null);
    void endSession();
  }, []);

  return (
    <SceneBoostContext.Provider value={setBoost}>
      {/* Mounted once, outside the router: switching pages never reloads the scene. */}
      <SceneBackground boost={boost} />

      {/* Clips the sliding page while it animates, so the offset never
          stretches the document and flashes a scrollbar. */}
      <div className="relative h-svh w-full overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={routeKey}
            initial={{ opacity: 0, y: reduced ? 0 : 26 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{
              opacity: 0,
              y: reduced ? 0 : -18,
              transition: { duration: reduced ? 0 : 0.45, ease: "easeIn" },
            }}
            transition={{ duration: reduced ? 0 : 0.75, ease: EASE }}
            className="relative z-10"
          >
            {/* The chunk for the current route is fetched while the startup
                screen is up; the screen steps aside only once it is ready. */}
            <Suspense fallback={null}>
              <RouteReady onReady={markRouteReady}>
                {route.view === "console" && <ConsoleView />}
                {route.view === "evidence" && (
                  <EvidenceView key={route.scanId ?? "list"} scanId={route.scanId} />
                )}
                {route.view === "docs" && <DocsView />}
                {route.view === "hero" && <Hero onSignOut={signOut} />}
              </RouteReady>
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Phase 6E: the sign-in screen is the gate between the startup splash
          and the application. It is an overlay, so the home screen is already
          loaded in the background when the user signs in. It stays up until
          the server confirms a session. */}
      <AnimatePresence>
        {authStatus === "anonymous" && (
          <motion.div
            key="auth"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.35, ease: "easeOut" }}
            className="fixed inset-0 z-50"
          >
            <SignUp
              onAuthenticated={completeSignIn}
              initialNotice={authNotice}
              oauthUser={pendingOAuthUser}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Phase 5: the minimal startup screen. It covers the app while it
          boots and is unmounted afterwards, so nothing of it can stay
          visible on the home page. */}
      <AnimatePresence>
        {booting && (
          <motion.div
            key="boot"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.6, ease: "easeOut" }}
            className="fixed inset-0 z-[100]"
          >
            <LoadingScreen />
          </motion.div>
        )}
      </AnimatePresence>
    </SceneBoostContext.Provider>
  );
}
