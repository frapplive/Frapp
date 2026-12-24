import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { START_WORDS } from "@repo/validation";
import {
  EMAIL_CODE_COPY,
  EMAIL_CODES_OFF_COPY,
  OAUTH_START_FAILED_COPY,
  WRONG_CREDENTIALS_COPY,
} from "./auth-error-copy";
import {
  signInSays,
  useSignInFlow,
  type SignInCalls,
} from "./use-sign-in-flow";

const EMAIL = "casey@example.com";

/** What GoTrue throws: a status, its own code, and its own sentence. */
const refused = (status: number, code: string, message = "") =>
  Object.assign(new Error(message), { status, code });
const outage = () => refused(503, "unexpected_failure");
const tooSoon = (seconds: number) =>
  refused(
    429,
    "over_email_send_rate_limit",
    `For security purposes, you can only request this after ${seconds} seconds.`,
  );

/** A call that is answered when the test says. */
function waiting() {
  let answer!: () => void;
  let refuse!: (error: unknown) => void;
  const call = new Promise<void>((resolve, reject) => {
    answer = resolve;
    refuse = reject;
  });
  return { call, answer, refuse };
}

const calls = {
  withProvider: vi.fn<SignInCalls["withProvider"]>(),
  sendCode: vi.fn<SignInCalls["sendCode"]>(),
  checkCode: vi.fn<SignInCalls["checkCode"]>(),
  sendConfirmation: vi.fn<SignInCalls["sendConfirmation"]>(),
  withPassword: vi.fn<SignInCalls["withPassword"]>(),
};
const said = {
  onProviderFailed: vi.fn(),
  onStart: vi.fn(),
  onSignedIn: vi.fn(),
  record: vi.fn(),
};

function open(startAt?: "ways" | "email" | "password") {
  const { result } = renderHook(() =>
    useSignInFlow({
      calls,
      ...said,
      startAt,
    }),
  );
  return {
    now: () => result.current,
    /** One press or one change, with whatever it starts answered. */
    async does(step: (flow: typeof result.current) => void) {
      await act(async () => step(result.current));
    },
  };
}

/** Up to the code step, with a code on its way to the address. */
async function atTheCode() {
  const flow = open("email");
  await flow.does(({ typeEmail }) => typeEmail(` ${EMAIL.toUpperCase()} `));
  await flow.does(({ submit }) => submit());
  return flow;
}

beforeEach(() => {
  vi.useFakeTimers();
  for (const call of Object.values(calls)) {
    call.mockReset();
    call.mockResolvedValue(undefined);
  }
  for (const heard of Object.values(said)) heard.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("Apple and Google", () => {
  it("holds every way in until the provider is over with", async () => {
    const google = waiting();
    calls.withProvider.mockReturnValueOnce(google.call);
    const flow = open();
    await flow.does(({ pick }) => pick("google"));
    expect(flow.now().doing).toBe("google");
    // A second press, or the other provider, waits for the first.
    await flow.does(({ pick }) => pick("apple"));
    expect(calls.withProvider).toHaveBeenCalledTimes(1);

    await act(async () => google.answer());
    expect(flow.now()).toMatchObject({ doing: null, stage: "ways" });
    expect(said.onProviderFailed).not.toHaveBeenCalled();
  });

  it("notes that signing in started, before the page is left for it", async () => {
    calls.withProvider.mockReturnValueOnce(waiting().call);
    const flow = open();
    await flow.does(({ pick }) => pick("apple"));
    expect(said.onStart).toHaveBeenCalledTimes(1);
    expect(said.record).toHaveBeenCalledWith({
      step: "sign-in-started",
      method: "apple",
    });
  });

  it("says why one didn't open, and lets the next be tried", async () => {
    calls.withProvider.mockRejectedValueOnce("blocked");
    const flow = open();
    await flow.does(({ pick }) => pick("google"));
    expect(said.onProviderFailed).toHaveBeenCalledWith(OAUTH_START_FAILED_COPY);
    // A toast's to say, never a field's.
    expect(flow.now()).toMatchObject({ doing: null, error: null });
    await flow.does(({ pick }) => pick("google"));
    expect(calls.withProvider).toHaveBeenCalledTimes(2);
  });
});

describe("a code by email", () => {
  it("goes to the address as it is written down, then asks for the digits", async () => {
    const flow = await atTheCode();
    expect(calls.sendCode).toHaveBeenCalledWith(EMAIL);
    expect(flow.now()).toMatchObject({
      stage: "code",
      sent: { to: EMAIL, confirm: false },
      seconds: 60,
      doing: null,
    });
    expect(said.record).toHaveBeenCalledWith({ step: "email-code-sent" });
  });

  it("sends nothing to something that isn't an address", async () => {
    const flow = open("email");
    await flow.does(({ typeEmail }) => typeEmail("casey"));
    await flow.does(({ submit }) => submit());
    expect(calls.sendCode).not.toHaveBeenCalled();
    expect(flow.now().error).toBe(EMAIL_CODE_COPY.invalidEmail);
    // Typing again is the answer to it.
    await flow.does(({ typeEmail }) => typeEmail("casey@"));
    expect(flow.now().error).toBeNull();
  });

  it("goes on to the digits when one was sent under a minute ago", async () => {
    calls.sendCode.mockRejectedValueOnce(tooSoon(44));
    const flow = await atTheCode();
    expect(flow.now()).toMatchObject({ stage: "code", seconds: 44 });
  });

  it("says a refused address beside it, and anything else in a toast", async () => {
    calls.sendCode.mockRejectedValueOnce(refused(400, "email_address_invalid"));
    const flow = await atTheCode();
    expect(flow.now()).toMatchObject({
      stage: "email",
      error: EMAIL_CODE_COPY.invalidEmail,
      failure: null,
    });

    // Nothing is wrong with the address.
    calls.sendCode.mockRejectedValueOnce(refused(422, "otp_disabled"));
    await flow.does(({ submit }) => submit());
    expect(flow.now()).toMatchObject({
      error: null,
      failure: { retry: false },
    });
    expect(flow.now().failure?.line).toContain(EMAIL_CODES_OFF_COPY);

    calls.sendCode.mockRejectedValueOnce(outage());
    await flow.does(({ submit }) => submit());
    expect(flow.now().error).toBeNull();
    expect(flow.now().failure?.line).toContain(EMAIL_CODE_COPY.sendFailed);
    await flow.does(({ tryAgain }) => tryAgain());
    expect(flow.now().stage).toBe("code");
  });

  it("checks the digits as the last one goes in, and says who signed in", async () => {
    const flow = await atTheCode();
    await flow.does(({ typeCode }) => typeCode("12345"));
    expect(calls.checkCode).not.toHaveBeenCalled();
    await flow.does(({ typeCode }) => typeCode("123456"));
    expect(calls.checkCode).toHaveBeenCalledExactlyOnceWith(EMAIL, "123456");
    expect(said.record).toHaveBeenCalledWith({ step: "email-code-verified" });
    expect(said.onSignedIn).toHaveBeenCalledTimes(1);
  });

  it("keeps the digits being checked, and stays on the step", async () => {
    calls.checkCode.mockReturnValueOnce(waiting().call);
    const flow = await atTheCode();
    await flow.does(({ typeCode }) => typeCode("123456"));
    expect(flow.now().doing).toBe("check");
    await flow.does(({ typeCode }) => typeCode("12345"));
    expect(flow.now().code).toBe("123456");
    expect(flow.now().back).toBeNull();
  });

  it("empties the boxes for a wrong code, and rattles the door", async () => {
    calls.checkCode.mockRejectedValue(refused(403, "otp_expired"));
    const flow = await atTheCode();
    await flow.does(({ typeCode }) => typeCode("000000"));
    expect(flow.now()).toMatchObject({
      code: "",
      wrongCodes: 1,
      error: EMAIL_CODE_COPY.wrongCode,
      failure: null,
    });
    await flow.does(({ typeCode }) => typeCode("000001"));
    expect(flow.now().wrongCodes).toBe(2);
  });

  it("keeps the digits through an outage, and tries the same ones again", async () => {
    calls.checkCode.mockRejectedValueOnce(outage());
    const flow = await atTheCode();
    await flow.does(({ typeCode }) => typeCode("123456"));
    expect(flow.now()).toMatchObject({
      code: "123456",
      wrongCodes: 0,
      error: null,
    });
    expect(flow.now().failure?.line).toContain(EMAIL_CODE_COPY.checkFailed);
    await flow.does(({ tryAgain }) => tryAgain());
    expect(calls.checkCode).toHaveBeenLastCalledWith(EMAIL, "123456");
    expect(said.onSignedIn).toHaveBeenCalledTimes(1);
  });

  it("sends another, and waits a minute from it", async () => {
    const flow = await atTheCode();
    await flow.does(({ typeCode }) => typeCode("12"));
    act(() => void vi.advanceTimersByTime(60_000));
    expect(flow.now().seconds).toBe(0);
    await flow.does(({ sendAgain }) => sendAgain());
    expect(calls.sendCode).toHaveBeenCalledTimes(2);
    expect(flow.now()).toMatchObject({ code: "", seconds: 60 });
  });

  it.each([
    ["is too soon", tooSoon(12)],
    ["fails", outage()],
  ])(
    "checks the last email's code, typed while another was asked for, when that %s",
    async (_, why) => {
      const flow = await atTheCode();
      const another = waiting();
      calls.sendCode.mockReturnValueOnce(another.call);
      await flow.does(({ sendAgain }) => sendAgain());
      await flow.does(({ typeCode }) => typeCode("123456"));
      expect(calls.checkCode).not.toHaveBeenCalled();
      await act(async () => another.refuse(why));
      expect(calls.checkCode).toHaveBeenCalledExactlyOnceWith(EMAIL, "123456");
      expect(flow.now()).toMatchObject({ doing: null, failure: null });
      expect(said.onSignedIn).toHaveBeenCalledOnce();
    },
  );

  it("takes the wait it is told of, and offers another where one can help", async () => {
    const flow = await atTheCode();
    calls.sendCode.mockRejectedValueOnce(tooSoon(12));
    await flow.does(({ sendAgain }) => sendAgain());
    expect(flow.now()).toMatchObject({ seconds: 12, failure: null });
    calls.sendCode.mockRejectedValueOnce(outage());
    await flow.does(({ sendAgain }) => sendAgain());
    expect(flow.now().failure).toMatchObject({ retry: true });
    await flow.does(({ tryAgain }) => tryAgain());
    expect(calls.sendCode).toHaveBeenCalledTimes(4);
  });
});

describe("a password", () => {
  async function withPassword() {
    const flow = open("password");
    await flow.does(({ typeEmail }) => typeEmail(EMAIL));
    await flow.does(({ typePassword }) => typePassword("correct horse"));
    await flow.does(({ submit }) => submit());
    return flow;
  }

  it("is never sent empty", async () => {
    const flow = open("password");
    await flow.does(({ typeEmail }) => typeEmail(EMAIL));
    await flow.does(({ submit }) => submit());
    expect(calls.withPassword).not.toHaveBeenCalled();
    expect(flow.now()).toMatchObject({ doing: null, error: null });
  });

  it("signs in, and is noted as the way in that was tried", async () => {
    await withPassword();
    expect(calls.withPassword).toHaveBeenCalledWith(EMAIL, "correct horse");
    expect(said.record).toHaveBeenCalledWith({
      step: "sign-in-started",
      method: "password",
    });
    expect(said.onSignedIn).toHaveBeenCalledTimes(1);
  });

  it("is emptied when it was wrong, and kept when it never got there", async () => {
    calls.withPassword.mockRejectedValueOnce(
      refused(400, "invalid_credentials"),
    );
    const flow = await withPassword();
    expect(flow.now()).toMatchObject({
      password: "",
      email: EMAIL,
      error: WRONG_CREDENTIALS_COPY,
    });

    calls.withPassword.mockRejectedValueOnce(outage());
    await flow.does(({ typePassword }) => typePassword("correct horse"));
    await flow.does(({ submit }) => submit());
    expect(flow.now()).toMatchObject({
      password: "correct horse",
      error: null,
      failure: { retry: true },
    });
  });

  it("asks for the sign-up email's code when the address was never confirmed", async () => {
    calls.withPassword.mockRejectedValueOnce(
      refused(400, "email_not_confirmed"),
    );
    const flow = await withPassword();
    // Nothing went out just now, so another can be sent at once.
    expect(flow.now()).toMatchObject({
      stage: "code",
      sent: { to: EMAIL, confirm: true },
      seconds: 0,
    });
    await flow.does(({ sendAgain }) => sendAgain());
    expect(calls.sendConfirmation).toHaveBeenCalledWith(EMAIL);
    expect(calls.sendCode).not.toHaveBeenCalled();
  });
});

it("says what each step asks, and nothing over the ways in", async () => {
  const flow = open();
  expect(signInSays(flow.now())).toBeNull();
  await flow.does(({ withEmail }) => withEmail());
  expect(signInSays(flow.now())?.title).toBe(START_WORDS.emailTitle);
  await flow.does(({ withPassword }) => withPassword());
  expect(signInSays(flow.now())?.title).toBe(START_WORDS.passwordTitle);
  await flow.does(({ back }) => back?.());
  await flow.does(({ typeEmail }) => typeEmail(EMAIL));
  await flow.does(({ submit }) => submit());
  expect(signInSays(flow.now())).toEqual({
    title: START_WORDS.codeTitle,
    line: START_WORDS.codeLine(EMAIL),
  });
});

describe("going back", () => {
  it("goes a step at a time, and leaves what went wrong behind", async () => {
    const flow = open();
    expect(flow.now().back).toBeNull();
    await flow.does(({ withEmail }) => withEmail());
    await flow.does(({ submit }) => submit());
    expect(flow.now().error).not.toBeNull();
    await flow.does(({ withPassword }) => withPassword());
    expect(flow.now()).toMatchObject({ stage: "password", error: null });
    await flow.does(({ back }) => back?.());
    expect(flow.now().stage).toBe("email");
    await flow.does(({ back }) => back?.());
    expect(flow.now().stage).toBe("ways");
  });

  it("goes from the digits to the address, which is still there to change", async () => {
    const flow = await atTheCode();
    await flow.does(({ back }) => back?.());
    expect(flow.now()).toMatchObject({ stage: "email" });
    expect(flow.now().email.trim().toLowerCase()).toBe(EMAIL);
  });
});
