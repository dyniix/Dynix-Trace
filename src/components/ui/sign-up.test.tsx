import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import SignUp from "@/components/ui/sign-up";
import * as authApi from "@/lib/auth-api";
import type { ProvidersStatus, SessionUser } from "@/lib/auth-api";

vi.mock("@/lib/auth-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth-api")>();
  return {
    ...actual,
    fetchProviders: vi.fn(),
    registerAccount: vi.fn(),
    loginWithPassword: vi.fn(),
    requestPasswordReset: vi.fn(),
    submitPasswordReset: vi.fn(),
    oauthStartUrl: (provider: string) => `http://api.test/api/auth/${provider}/start`,
  };
});

const user: SessionUser = {
  id: "usr_1",
  email: "user@example.com",
  displayName: null,
  avatarUrl: null,
  emailVerified: true,
  hasPassword: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const providers: ProvidersStatus = {
  google: true,
  github: true,
  email: true,
  emailDelivery: "file",
};

beforeEach(() => {
  window.location.hash = "";
  window.history.replaceState(null, "", "/");
  vi.mocked(authApi.fetchProviders).mockResolvedValue(providers);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function fillEmail(value: string) {
  fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value } });
}

async function goToPassword(email = "user@example.com") {
  fillEmail(email);
  fireEvent.click(screen.getByRole("button", { name: "Continue with email" }));
  await screen.findByText("Create your password", {}, { timeout: 4000 });
}

async function signUpWith(password = "password123") {
  await goToPassword();
  fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Submit password" }));
  await screen.findByText("One Last Step", {}, { timeout: 4000 });
  fireEvent.change(screen.getByPlaceholderText("Confirm Password"), {
    target: { value: password },
  });
  fireEvent.click(screen.getByRole("button", { name: "Finish sign-up" }));
}

describe("Phase 6 sign-in screen", () => {
  it("opens on the email step with the brand, the providers and the OR divider", async () => {
    render(<SignUp onAuthenticated={() => {}} />);

    expect(screen.getByText("DYNIX")).toBeTruthy();
    expect(await screen.findByText("Get started with Us", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Google/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /GitHub/i })).toBeTruthy();
    expect(screen.getByText("OR")).toBeTruthy();
    expect(screen.getByPlaceholderText("Email")).toBeTruthy();
    expect(authApi.fetchProviders).toHaveBeenCalled();
  });

  it("only advances to the password step with a valid email", async () => {
    render(<SignUp onAuthenticated={() => {}} />);

    fillEmail("not-an-email");
    fireEvent.click(screen.getByRole("button", { name: "Continue with email" }));
    expect(screen.queryByPlaceholderText("Password")).toBeNull();

    fillEmail("user@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Continue with email" }));
    expect(await screen.findByText("Create your password", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByPlaceholderText("Password")).toBeTruthy();
    expect(screen.getByPlaceholderText("Email")).toBeTruthy();
  });

  it("keeps the email visible on the password step and goes back", async () => {
    render(<SignUp onAuthenticated={() => {}} />);
    await goToPassword();

    expect(screen.getByPlaceholderText("Email")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Go back/i }));
    expect(await screen.findByText("Get started with Us", {}, { timeout: 4000 })).toBeTruthy();
  });

  it("refuses mismatching passwords without contacting the server", async () => {
    render(<SignUp onAuthenticated={() => {}} />);
    await goToPassword();
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit password" }));
    await screen.findByText("One Last Step", {}, { timeout: 4000 });

    fireEvent.change(screen.getByPlaceholderText("Confirm Password"), {
      target: { value: "different123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Finish sign-up" }));

    expect(screen.getByTestId("sign-up-modal")).toBeTruthy();
    expect(screen.getByText("Passwords do not match!")).toBeTruthy();
    expect(authApi.registerAccount).not.toHaveBeenCalled();
  });

  it("registers, signs in and hands the authenticated user to the app", async () => {
    vi.mocked(authApi.registerAccount).mockResolvedValue(user);
    vi.mocked(authApi.loginWithPassword).mockResolvedValue(user);
    const onAuthenticated = vi.fn();

    render(<SignUp onAuthenticated={onAuthenticated} />);
    await signUpWith();

    expect(await screen.findByTestId("sign-up-success", {}, { timeout: 4000 })).toBeTruthy();
    expect(authApi.registerAccount).toHaveBeenCalledWith("user@example.com", "password123");
    expect(authApi.loginWithPassword).toHaveBeenCalledWith("user@example.com", "password123");

    fireEvent.click(screen.getByRole("button", { name: /Enter DYNIX/i }));
    expect(onAuthenticated).toHaveBeenCalledWith(user);
  });

  it("registers and signs in immediately, with no email verification round trip", async () => {
    vi.mocked(authApi.registerAccount).mockResolvedValue(user);
    vi.mocked(authApi.loginWithPassword).mockResolvedValue(user);

    render(<SignUp onAuthenticated={() => {}} />);
    await signUpWith();

    expect(await screen.findByTestId("sign-up-success", {}, { timeout: 4000 })).toBeTruthy();
    expect(authApi.loginWithPassword).toHaveBeenCalledWith("user@example.com", "password123");
  });

  it("signs in through the existing screen without the confirmation step", async () => {
    vi.mocked(authApi.loginWithPassword).mockResolvedValue(user);
    const onAuthenticated = vi.fn();
    render(<SignUp onAuthenticated={onAuthenticated} />);

    fireEvent.click(screen.getByRole("button", { name: /Already have an account/i }));
    fillEmail("user@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Continue with email" }));
    await screen.findByText("Enter your password", {}, { timeout: 4000 });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit password" }));

    expect(await screen.findByTestId("sign-up-success", {}, { timeout: 4000 })).toBeTruthy();
    expect(authApi.registerAccount).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Enter DYNIX/i }));
    expect(onAuthenticated).toHaveBeenCalledWith(user);
  });

  it("holds the same loading screen after password sign-in before the welcome screen", async () => {
    vi.mocked(authApi.loginWithPassword).mockResolvedValue(user);
    render(<SignUp onAuthenticated={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: /Already have an account/i }));
    fillEmail("user@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Continue with email" }));
    await screen.findByText("Enter your password", {}, { timeout: 4000 });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit password" }));

    expect(await screen.findByTestId("auth-loader")).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(screen.getByTestId("auth-loader")).toBeTruthy();
    expect(screen.queryByTestId("sign-up-success")).toBeNull();
    expect(await screen.findByTestId("sign-up-success", {}, { timeout: 4000 })).toBeTruthy();
  });

  it("starts the real OAuth round trip from the provider buttons", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    render(<SignUp onAuthenticated={() => {}} />);
    await screen.findByText("Get started with Us", {}, { timeout: 4000 });

    fireEvent.click(screen.getByRole("button", { name: /Google/i }));
    expect(assign).toHaveBeenCalledWith("http://api.test/api/auth/google/start");

    fireEvent.click(screen.getByRole("button", { name: /GitHub/i }));
    expect(assign).toHaveBeenCalledWith("http://api.test/api/auth/github/start");
  });

  it("plays the welcome sequence after an OAuth redirect without stalling in StrictMode", async () => {
    const onAuthenticated = vi.fn();
    render(
      <StrictMode>
        <SignUp onAuthenticated={onAuthenticated} oauthUser={user} />
      </StrictMode>,
    );

    expect(screen.getByTestId("sign-up-modal")).toBeTruthy();
    expect(screen.getByTestId("auth-loader")).toBeTruthy();
    expect(screen.getByText("Signing you in...")).toBeTruthy();
    expect(await screen.findByTestId("sign-up-success", {}, { timeout: 6000 })).toBeTruthy();
    expect(screen.getByText("Welcome Back!")).toBeTruthy();
    expect(onAuthenticated).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Enter DYNIX/i }));
    expect(onAuthenticated).toHaveBeenCalledWith(user);
  });

  it("reports unconfigured providers instead of navigating", async () => {
    vi.mocked(authApi.fetchProviders).mockResolvedValue({ ...providers, google: false });
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    render(<SignUp onAuthenticated={() => {}} />);
    await screen.findByText("Get started with Us", {}, { timeout: 4000 });

    fireEvent.click(screen.getByRole("button", { name: /Google/i }));
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByTestId("auth-notice").textContent).toContain("not configured");
  });
});
