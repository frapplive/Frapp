import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMAIL_CODE_COPY } from "@repo/hooks/auth-error-copy";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { JOIN_WORDS } from "@repo/validation";

/** The ways in under the invite (Cutover 4.2, #6560). */
const state = vi.hoisted(() => ({
  verify: vi.fn(async () => ({ error: null as unknown })),
  password: vi.fn(async () => ({ error: null as unknown })),
  resend: vi.fn(async () => ({ error: null as unknown })),
  send: vi.fn(async () => undefined),
  startOAuth: vi.fn(async () => ({ error: null, handedOff: false })),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      verifyOtp: state.verify,
      signInWithPassword: state.password,
      resend: state.resend,
    },
  }),
}));
vi.mock("@/lib/auth/email-code", () => ({ requestEmailCode: state.send }));
vi.mock("@/lib/auth/oauth", () => ({
  startWebOAuth: state.startOAuth,
  describeOAuthKickoffError: () => "Unable to start sign-in.",
  DESKTOP_HANDOFF_COPY: "Sign-in opened in your browser",
}));
vi.mock("@/lib/sentry/auth-failures", () => ({ reportAuthFailure: vi.fn() }));

const { SignInWays } = await import("./sign-in-ways");
type SignInStep = import("./sign-in-ways").SignInStep;

/** The first of the six boxes, which a paste or a suggestion fills. */
const firstBox = () =>
  screen.findByLabelText(`${EMAIL_CODE_COPY.codeLabel}, digit 1 of 6`);

/** Lets `seconds` of the countdown pass, one second at a time. */
async function tick(seconds: number) {
  for (let left = seconds; left > 0; left -= 1) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
  }
}

/** Pastes the code into the boxes, as Mail's suggestion lands. */
async function enterCode(code: string) {
  fireEvent.paste(await firstBox(), {
    clipboardData: { getData: () => code },
  });
}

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
    expect(state.send).toHaveBeenCalledWith("jordan@state.edu");
    await enterCode("123456");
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
    await enterCode("000000");
    expect(
      await screen.findByText(EMAIL_CODE_COPY.wrongCode),
    ).toBeInTheDocument();
    expect(await firstBox()).toHaveValue("");
    // Back in the first box, so the member can just retype.
    await waitFor(async () => expect(await firstBox()).toHaveFocus());
    expect(given.onSignedIn).not.toHaveBeenCalled();
  });

  it("keeps the digits after a failed check and offers Try again", async () => {
    state.verify
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ error: null });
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
    await enterCode("482913");
    await waitFor(() => expect(said.toast).toHaveBeenCalled());
    const failed = said.toast.mock.calls.at(-1)?.[0];
    expect(failed).toMatchObject({
      tone: "error",
      retry: expect.any(Function),
    });
    act(() => failed.retry());
    await waitFor(() => expect(given.onSignedIn).toHaveBeenCalled());
    expect(state.verify).toHaveBeenLastCalledWith(
      expect.objectContaining({ token: "482913" }),
    );
  });

  it("sends the same digits again from the page, once the toast is closed", async () => {
    state.verify
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ error: null });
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
    await enterCode("482913");
    await userEvent.click(
      await screen.findByRole("button", { name: SIGN_IN_WORDS.tryAgain }),
    );
    await waitFor(() => expect(given.onSignedIn).toHaveBeenCalled());
    expect(state.verify).toHaveBeenLastCalledWith(
      expect.objectContaining({ token: "482913" }),
    );
  });

  it("says in a toast that the code couldn't be sent, and beside the field what is wrong with the address", async () => {
    state.send.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<SignInWays {...props()} />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.email }),
    );
    const field = screen.getByRole("textbox", { name: JOIN_WORDS.emailLabel });
    const send = screen.getByRole("button", {
      name: EMAIL_CODE_COPY.sendLabel,
    });
    await userEvent.type(field, "jordan");
    fireEvent.submit(field.closest("form")!);
    expect(screen.getByText(EMAIL_CODE_COPY.invalidEmail)).toBeInTheDocument();
    expect(said.toast).not.toHaveBeenCalled();

    await userEvent.type(field, "@state.edu");
    await userEvent.click(send);
    await waitFor(() => expect(said.toast).toHaveBeenCalledOnce());
    const failed = said.toast.mock.calls[0]?.[0];
    expect(failed).toMatchObject({ tone: "error" });
    expect(screen.queryByText(failed.line)).toBeNull();
    act(() => failed.retry());
    await firstBox();
    expect(state.send).toHaveBeenCalledTimes(2);
  });

  it("draws six boxes for the code, the last filled one glowing gold, offered from Mail", async () => {
    render(<SignInWays {...props()} />);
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
    expect(await firstBox()).toHaveAttribute("autocomplete", "one-time-code");
    expect(
      screen.getByText(SIGN_IN_WORDS.codeLine("j•••@state.edu")),
    ).toBeInTheDocument();
    state.verify.mockImplementationOnce(() => new Promise(() => undefined));
    fireEvent.paste(await firstBox(), {
      clipboardData: { getData: () => "482" },
    });
    const lit = document.querySelectorAll("[data-glow]");
    expect(lit).toHaveLength(1);
    expect(lit[0]).toHaveAccessibleName(
      `${EMAIL_CODE_COPY.codeLabel}, digit 3 of 6`,
    );
    expect(lit[0]?.className).toContain("fr:border-house-gold");
  });

  it("counts Send again down from a minute, then sends again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<SignInWays {...props()} />);
      fireEvent.click(screen.getByRole("button", { name: JOIN_WORDS.email }));
      fireEvent.change(
        screen.getByRole("textbox", { name: JOIN_WORDS.emailLabel }),
        { target: { value: "jordan@state.edu" } },
      );
      fireEvent.click(
        screen.getByRole("button", { name: EMAIL_CODE_COPY.sendLabel }),
      );
      expect(await screen.findByText("Send again in 1:00")).toBeInTheDocument();
      await tick(18);
      expect(screen.getByText("Send again in 0:42")).toBeInTheDocument();
      await tick(42);
      fireEvent.click(
        screen.getByRole("button", { name: SIGN_IN_WORDS.sendAgain }),
      );
      await waitFor(() => expect(state.send).toHaveBeenCalledTimes(2));
      expect(await screen.findByText("Send again in 1:00")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers no password unless the page asks for it", () => {
    render(<SignInWays {...props()} />);
    expect(
      screen.queryByRole("button", { name: SIGN_IN_WORDS.havePassword }),
    ).toBeNull();
  });

  it("signs a password account in, tucked under Have a password?", async () => {
    const given = props();
    render(<SignInWays {...given} returning />);
    // Under the address, not among the ways in (#8311).
    expect(
      screen.queryByRole("button", { name: SIGN_IN_WORDS.havePassword }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.email }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: SIGN_IN_WORDS.havePassword }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: JOIN_WORDS.emailLabel }),
      "jordan@state.edu",
    );
    await userEvent.type(
      screen.getByLabelText(SIGN_IN_WORDS.passwordLabel),
      "hunter22",
    );
    await userEvent.click(
      screen.getByRole("button", { name: SIGN_IN_WORDS.signIn }),
    );
    expect(state.password).toHaveBeenCalledWith({
      email: "jordan@state.edu",
      password: "hunter22",
    });
    await waitFor(() => expect(given.onSignedIn).toHaveBeenCalled());
  });

  it("asks an unconfirmed password account for its sign-up code", async () => {
    state.password.mockResolvedValueOnce({
      error: { code: "email_not_confirmed", status: 400 },
    });
    const onStage = vi.fn();
    render(<SignInWays {...props()} returning onStage={onStage} />);
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.email }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: SIGN_IN_WORDS.havePassword }),
    );
    await userEvent.type(
      screen.getByRole("textbox", { name: JOIN_WORDS.emailLabel }),
      "jordan@state.edu",
    );
    await userEvent.type(
      screen.getByLabelText(SIGN_IN_WORDS.passwordLabel),
      "hunter22",
    );
    await userEvent.click(
      screen.getByRole("button", { name: SIGN_IN_WORDS.signIn }),
    );
    expect(await firstBox()).toBeInTheDocument();
    expect(onStage).toHaveBeenLastCalledWith({
      kind: "code",
      email: "jordan@state.edu",
      confirm: true,
    });
    // Its email may be old: Send again is offered at once, and sends the
    // confirmation again.
    await userEvent.click(
      screen.getByRole("button", { name: SIGN_IN_WORDS.sendAgain }),
    );
    // Exactly this: no emailRedirectTo, since the email carries no link (#6136).
    expect(state.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "jordan@state.edu",
    });
  });

  it("hands a page each step's parts, and leaves its own line and Back out", async () => {
    const steps: SignInStep[] = [];
    const step = (given: SignInStep) => {
      steps.push(given);
      return <div data-testid="step">{given.body}</div>;
    };
    render(<SignInWays {...props()} returning step={step} />);
    // The ways in are not a step.
    expect(screen.queryByTestId("step")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: JOIN_WORDS.email }),
    );
    expect(steps.at(-1)?.stage).toEqual({ kind: "email" });
    // The page's title asks for the address, so the field's label is read,
    // not drawn; the page's bar holds the way back.
    const address = screen.getByRole("textbox", {
      name: JOIN_WORDS.emailLabel,
    });
    expect(screen.getByText(JOIN_WORDS.emailLabel)).toHaveClass("fr:sr-only");
    expect(screen.queryByRole("button", { name: JOIN_WORDS.back })).toBeNull();
    await userEvent.type(address, "jordan@state.edu");
    await userEvent.click(
      screen.getByRole("button", { name: EMAIL_CODE_COPY.sendLabel }),
    );
    expect(await firstBox()).toBeInTheDocument();
    expect(steps.at(-1)?.stage).toEqual({
      kind: "code",
      email: "jordan@state.edu",
      confirm: false,
    });
    // The page says who the code went to.
    expect(
      screen.queryByText(SIGN_IN_WORDS.codeLine("j•••@state.edu")),
    ).toBeNull();
    // The step's way back returns to the address, with what was typed.
    act(() => steps.at(-1)!.onBack());
    expect(
      screen.getByRole("textbox", { name: JOIN_WORDS.emailLabel }),
    ).toHaveValue("jordan@state.edu");
  });

  it("opens on the address for a page that comes back to its step", () => {
    render(
      <SignInWays
        {...props()}
        returning
        startWith="email"
        step={(s) => s.body}
      />,
    );
    expect(
      screen.getByRole("textbox", { name: JOIN_WORDS.emailLabel }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: JOIN_WORDS.apple })).toBeNull();
  });
});
