import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMAIL_CODE_COPY,
  OAUTH_MEMBERSHIP_HINT,
} from "@repo/hooks/auth-error-copy";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { JOIN_WORDS } from "@repo/validation";

/**
 * Sign-in in the new Frapp (Cutover 4.6, #6564; `M-Phone` 1 at web size,
 * `N-PhoneStates` 1): Frapp's gold, the outline, and the ways in.
 */
const state = vi.hoisted(() => ({
  params: new URLSearchParams(),
  send: vi.fn(async () => undefined),
  verify: vi.fn(async () => ({ error: null as unknown })),
  startOAuth: vi.fn(async () => ({ error: null, handedOff: false })),
  toast: vi.fn(),
  clearShellCache: vi.fn(),
  replace: vi.fn(),
  desktop: null as object | null,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => state.params,
  useRouter: () => ({ replace: state.replace, push: vi.fn() }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: { verifyOtp: state.verify, signInWithPassword: vi.fn() },
  }),
}));
vi.mock("@/lib/auth/email-code", () => ({ requestEmailCode: state.send }));
vi.mock("@/lib/auth/oauth", () => ({
  startWebOAuth: state.startOAuth,
  describeOAuthKickoffError: () => "Unable to start sign-in.",
  DESKTOP_HANDOFF_COPY: "Sign-in opened in your browser",
}));
vi.mock("@/lib/desktop/bridge", () => ({
  desktopBridge: () => state.desktop,
}));
vi.mock("@/lib/sentry/auth-failures", () => ({ reportAuthFailure: vi.fn() }));
vi.mock("@/lib/shell-cache/shell-cache-clear", () => ({
  clearShellCache: state.clearShellCache,
}));
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../ui/toast")>()),
  toast: state.toast,
}));

const { SignInPage } = await import("./sign-in-page");

const assign = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  state.params = new URLSearchParams();
  state.desktop = null;
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...window.location, assign, origin: "https://app.frapp.test" },
  });
});
afterEach(cleanup);

describe("SignInPage", () => {
  it("speaks in Frapp's gold over the outline, with the ways in and no old-phone code", async () => {
    render(<SignInPage />);
    expect(
      await screen.findByRole("heading", { name: SIGN_IN_WORDS.title.browser }),
    ).toBeInTheDocument();
    expect(screen.getByText(SIGN_IN_WORDS.eyebrow).className).toContain(
      "fr:text-house-gold",
    );
    expect(
      document.querySelector('[data-house-state="outline"]'),
    ).not.toBeNull();
    const names = screen
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(names).toEqual([
      SIGN_IN_WORDS.paste,
      JOIN_WORDS.apple,
      JOIN_WORDS.google,
      JOIN_WORDS.email,
      SIGN_IN_WORDS.havePassword,
    ]);
    // Password sign-up is gone (Paul, 2026-12-17, #6460).
    expect(screen.queryByText(/with a password/i)).toBeNull();
    expect(screen.getByText(OAUTH_MEMBERSHIP_HINT)).toBeInTheDocument();
    expect(screen.getByText(SIGN_IN_WORDS.joining)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Terms" })).toBeInTheDocument();
    expect(screen.queryByText(/old phone/i)).toBeNull();
    expect(state.clearShellCache).toHaveBeenCalled();
  });

  it("says this computer in the desktop app", async () => {
    state.desktop = { openExternal: vi.fn() };
    render(<SignInPage />);
    expect(
      await screen.findByRole("heading", {
        name: SIGN_IN_WORDS.title.computer,
      }),
    ).toBeInTheDocument();
  });

  it("sends Google back to the guarded redirectTo", async () => {
    state.params = new URLSearchParams({ redirectTo: "/events?day=2026-12-16" });
    render(<SignInPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: JOIN_WORDS.google }),
    );
    expect(state.startOAuth).toHaveBeenCalledWith(
      expect.anything(),
      "google",
      expect.any(String),
      "/events?day=2026-12-16",
    );
  });

  it("refuses an outside redirectTo", async () => {
    state.params = new URLSearchParams({ redirectTo: "https://evil.test/" });
    render(<SignInPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: JOIN_WORDS.google }),
    );
    const sentTo = (
      state.startOAuth.mock.calls[0] as unknown as [unknown, unknown, unknown, string]
    )[3];
    expect(sentTo.startsWith("/")).toBe(true);
    expect(sentTo).not.toContain("evil");
  });

  it("turns into Check your email. with the masked address, then goes on to redirectTo", async () => {
    state.params = new URLSearchParams({ redirectTo: "/check-in?event=e1" });
    render(<SignInPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: JOIN_WORDS.email }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: JOIN_WORDS.emailLabel }),
      "jordan@state.edu",
    );
    await userEvent.click(
      screen.getByRole("button", { name: EMAIL_CODE_COPY.sendLabel }),
    );
    expect(
      await screen.findByRole("heading", { name: SIGN_IN_WORDS.codeTitle }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(SIGN_IN_WORDS.codeLine("j•••@state.edu")),
    ).toBeInTheDocument();
    // The heading carries the line, so the step doesn't say it twice.
    expect(
      screen.getAllByText(SIGN_IN_WORDS.codeLine("j•••@state.edu")),
    ).toHaveLength(1);
    expect(screen.queryByText(SIGN_IN_WORDS.joining)).toBeNull();
    fireEvent.paste(
      screen.getByLabelText(`${EMAIL_CODE_COPY.codeLabel}, digit 1 of 6`),
      { clipboardData: { getData: () => "482913" } },
    );
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("/check-in?event=e1"),
    );
  });

  it("opens a pasted invite from Joining a chapter?", async () => {
    render(<SignInPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: SIGN_IN_WORDS.paste }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: JOIN_WORDS.pasteLabel }),
      "https://app.frapp.live/join?token=abc123",
    );
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.pasteOpen }),
    );
    expect(state.replace).toHaveBeenCalledWith("/join?token=abc123");
  });

  it("says once that the session ended elsewhere", async () => {
    state.params = new URLSearchParams({ signedOut: "session_ended" });
    render(<SignInPage />);
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith({
        line: SIGN_IN_WORDS.sessionEnded,
      }),
    );
  });

  it("says a failed return's reason on arrival", async () => {
    state.params = new URLSearchParams({ authError: "otp_expired" });
    render(<SignInPage />);
    await waitFor(() => expect(state.toast).toHaveBeenCalledTimes(1));
  });
});
