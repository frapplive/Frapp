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
import {
  FIRST_SCREEN_SCENE,
  INVITE_PASTE_COPY,
  JOIN_WORDS,
} from "@repo/validation";

/**
 * Sign-in in the new Frapp (#8311): Frapp's name over a chapter using it and
 * the ways in, then the address and the code as steps of their own at
 * `/sign-in?step=email`. No house, no title, no paste row.
 */
const state = vi.hoisted(() => ({
  params: new URLSearchParams(),
  send: vi.fn(async () => undefined),
  verify: vi.fn(async () => ({ error: null as unknown })),
  startOAuth: vi.fn(async () => ({ error: null, handedOff: false })),
  toast: vi.fn(),
  clearShellCache: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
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
vi.mock("@/lib/sentry/auth-failures", () => ({ reportAuthFailure: vi.fn() }));
vi.mock("@/lib/shell-cache/shell-cache-clear", () => ({
  clearShellCache: state.clearShellCache,
}));
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

const { SignInPage } = await import("./sign-in-page");

const assign = vi.fn();
/** The page's own address, which a step's history entry moves. */
const address = window.location;
const emailField = () =>
  screen.getByRole("textbox", { name: JOIN_WORDS.emailLabel });

beforeEach(() => {
  vi.clearAllMocks();
  state.params = new URLSearchParams();
  window.history.replaceState(null, "", "/sign-in");
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      assign,
      origin: "https://app.frapp.test",
      get href() {
        return address.href;
      },
    },
  });
});
afterEach(cleanup);

describe("SignInPage", () => {
  it("shows Frapp's name over a chapter using it, with the ways in and nothing else", async () => {
    render(<SignInPage />);
    expect(
      await screen.findByRole("main", { name: SIGN_IN_WORDS.label }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: SIGN_IN_WORDS.eyebrow }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: FIRST_SCREEN_SCENE.label }),
    ).toBeInTheDocument();
    // The house is gone from sign-in (Paul, 2026-12-19).
    expect(document.querySelector("[data-house-state]")).toBeNull();
    const names = screen
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(names).toEqual([
      JOIN_WORDS.apple,
      JOIN_WORDS.google,
      JOIN_WORDS.email,
    ]);
    // Password sign-up is gone (Paul, 2026-12-17, #6460).
    expect(screen.queryByText(/with a password/i)).toBeNull();
    // No paste row and no university note (Paul, 2026-12-18).
    expect(screen.queryByText(OAUTH_MEMBERSHIP_HINT)).toBeNull();
    expect(screen.queryByText(INVITE_PASTE_COPY.title)).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("link", { name: "Terms" })).toBeInTheDocument();
    expect(screen.queryByText(/old phone/i)).toBeNull();
    expect(state.clearShellCache).toHaveBeenCalled();
  });

  it("asks for the address on a page of its own, at its own address", async () => {
    state.params = new URLSearchParams({ redirectTo: "/events" });
    window.history.replaceState(null, "", "/sign-in?redirectTo=%2Fevents");
    render(<SignInPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: JOIN_WORDS.email }),
    );
    expect(
      screen.getByRole("heading", { name: SIGN_IN_WORDS.emailTitle }),
    ).toBeInTheDocument();
    expect(emailField()).toHaveFocus();
    // One thing asked: the picture and the other ways in step aside.
    expect(screen.queryByRole("img", { name: FIRST_SCREEN_SCENE.label })).toBeNull();
    expect(screen.queryByRole("button", { name: JOIN_WORDS.apple })).toBeNull();
    expect(address.search).toBe("?redirectTo=%2Fevents&step=email");
    // Today's password accounts, under the address.
    await userEvent.click(
      screen.getByRole("button", { name: SIGN_IN_WORDS.havePassword }),
    );
    expect(
      screen.getByRole("heading", { name: SIGN_IN_WORDS.passwordTitle }),
    ).toBeInTheDocument();
    // The bar's Back is the browser's: the first screen is the entry under.
    await userEvent.click(screen.getByRole("button", { name: JOIN_WORDS.back }));
    expect(
      await screen.findByRole("button", { name: JOIN_WORDS.apple }),
    ).toBeInTheDocument();
    await waitFor(() => expect(address.search).toBe("?redirectTo=%2Fevents"));
  });

  it("follows the browser's Back to the first screen and Forward to the step", async () => {
    render(<SignInPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: JOIN_WORDS.email }),
    );
    await userEvent.type(emailField(), "jordan@state.edu");
    window.history.back();
    expect(
      await screen.findByRole("button", { name: JOIN_WORDS.apple }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    window.history.forward();
    expect(
      await screen.findByRole("heading", { name: SIGN_IN_WORDS.emailTitle }),
    ).toBeInTheDocument();
  });

  it("opens on the step its address names, and Back from it is the first screen", async () => {
    state.params = new URLSearchParams({ step: "email" });
    window.history.replaceState(null, "", "/sign-in?step=email");
    render(<SignInPage />);
    expect(
      await screen.findByRole("heading", { name: SIGN_IN_WORDS.emailTitle }),
    ).toBeInTheDocument();
    // No entry of this visit's under it: the address is put right in place.
    const entries = window.history.length;
    await userEvent.click(screen.getByRole("button", { name: JOIN_WORDS.back }));
    expect(screen.getByRole("button", { name: JOIN_WORDS.apple })).toBeInTheDocument();
    expect(address.search).toBe("");
    expect(window.history.length).toBe(entries);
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
    fireEvent.paste(
      screen.getByLabelText(`${EMAIL_CODE_COPY.codeLabel}, digit 1 of 6`),
      { clipboardData: { getData: () => "482913" } },
    );
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("/check-in?event=e1"),
    );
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
