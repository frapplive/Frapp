import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMAIL_CODE_COPY } from "@repo/hooks/auth-error-copy";
import { JOIN_WORDS } from "@repo/validation";

/** The ways in under the invite (Cutover 4.2, #6560). */
const state = vi.hoisted(() => ({
  verify: vi.fn(async () => ({ error: null as unknown })),
  send: vi.fn(async () => undefined),
  startOAuth: vi.fn(async () => ({ error: null, handedOff: false })),
}));

vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({ auth: { verifyOtp: state.verify } }),
}));
vi.mock("@/lib/auth/email-code", () => ({ requestEmailCode: state.send }));
vi.mock("@/lib/auth/oauth", () => ({
  startWebOAuth: state.startOAuth,
  describeOAuthKickoffError: () => "Unable to start sign-in.",
  DESKTOP_HANDOFF_COPY: "Sign-in opened in your browser",
}));
vi.mock("@/lib/sentry/auth-failures", () => ({ reportAuthFailure: vi.fn() }));

const { SignInWays } = await import("./sign-in-ways");

const props = () => ({
  returnTo: "/join?token=tok-1&then=join",
  onStart: vi.fn(),
  onSignedIn: vi.fn(),
  record: vi.fn(),
});

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("SignInWays", () => {
  it("offers Apple first, then Google, then an email code, over the Terms line", () => {
    render(<SignInWays {...props()} />);
    const names = screen
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(names).toEqual([
      JOIN_WORDS.apple,
      JOIN_WORDS.google,
      JOIN_WORDS.email,
    ]);
    expect(
      screen.getByText(JOIN_WORDS.terms.lead.trim(), { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Terms" })).toBeInTheDocument();
  });

  it("starts Google with the way back marked, and notes the tap first", async () => {
    const given = props();
    render(<SignInWays {...given} />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.google }),
    );
    expect(given.onStart).toHaveBeenCalled();
    expect(given.record).toHaveBeenCalledWith({
      step: "sign-in-started",
      method: "google",
    });
    expect(state.startOAuth).toHaveBeenCalledWith(
      expect.anything(),
      "google",
      window.location.origin,
      given.returnTo,
    );
  });

  it("signs in here with the six digits from the email", async () => {
    const given = props();
    render(<SignInWays {...given} />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.email }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: JOIN_WORDS.emailLabel }),
      "jordan@state.edu",
    );
    await userEvent.click(
      screen.getByRole("button", { name: EMAIL_CODE_COPY.sendLabel }),
    );
    expect(state.send).toHaveBeenCalledWith("jordan@state.edu", given.returnTo);
    await userEvent.type(
      await screen.findByRole("textbox", { name: EMAIL_CODE_COPY.codeLabel }),
      "123456",
    );
    await waitFor(() => expect(given.onSignedIn).toHaveBeenCalled());
    expect(state.verify).toHaveBeenCalledWith({
      email: "jordan@state.edu",
      token: "123456",
      type: "email",
    });
  });

  it("clears a wrong code and says so", async () => {
    state.verify.mockResolvedValueOnce({
      error: { status: 403, code: "otp_expired" },
    });
    const given = props();
    render(<SignInWays {...given} />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.email }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: JOIN_WORDS.emailLabel }),
      "jordan@state.edu",
    );
    await userEvent.click(
      screen.getByRole("button", { name: EMAIL_CODE_COPY.sendLabel }),
    );
    const field = await screen.findByRole("textbox", {
      name: EMAIL_CODE_COPY.codeLabel,
    });
    await userEvent.type(field, "000000");
    expect(
      await screen.findByText(EMAIL_CODE_COPY.wrongCode),
    ).toBeInTheDocument();
    expect(field).toHaveValue("");
    expect(given.onSignedIn).not.toHaveBeenCalled();
  });
});
