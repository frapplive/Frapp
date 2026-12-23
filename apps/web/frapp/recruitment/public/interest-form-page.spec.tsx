import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InterestFormPage } from "./interest-form-page";

/**
 * The public interest form in the new look (3G9, #7422), ported from today's
 * page's spec: verify first, the approved consent text above Send with the
 * required box, the QR label carried to the submission, a timed-out proof
 * sending the visitor back with the reason, and the resend's wait.
 */

const state = vi.hoisted(() => ({
  startMutate: vi.fn(),
  verifyMutate: vi.fn(),
  submitMutate: vi.fn(),
  toast: vi.fn(),
  down: vi.fn(),
  refetch: vi.fn(),
  form: {
    isPending: false,
    isError: false,
    isFetching: false,
    error: undefined as unknown,
    data: undefined as unknown,
    refetch: vi.fn(),
  },
  asked: [] as (string | null)[],
}));

const FORM = {
  slug: "k3mz8qpt2a",
  kind: "chapter",
  is_open: true,
  opens_at: null,
  chapters: [],
  chapter: {
    name: "Phi Gamma Delta",
    university: "RPI",
    mark_text: null,
    accent_color: null,
  },
  blurb: "Come meet us.",
  questions: [
    { id: "q1", type: "short_answer", title: "Your major?", required: true },
  ],
  ask_referrer: true,
  source_label: "tabling-quad",
  verify: { school_name: "RPI", domains: ["rpi.edu"] },
  consent: {
    version: "2026-11-24",
    runs: [
      { text: "By submitting, you share this information with " },
      { text: "Phi Gamma Delta", strong: true },
      { text: " at RPI so they can contact you about joining." },
    ],
    agree_label: "I agree, and I'm 18 or older",
  },
};

vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    state.toast,
    state.down,
  ),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  usePublicInterestForm: (_slug: string, src: string | null) => {
    state.asked.push(src);
    return state.form;
  },
  useStartInterestFormCode: () => ({
    mutate: state.startMutate,
    isPending: false,
  }),
  useVerifyInterestFormCode: () => ({
    mutate: state.verifyMutate,
    isPending: false,
  }),
  useSubmitInterestForm: () => ({
    mutate: state.submitMutate,
    isPending: false,
  }),
}));

afterEach(cleanup);

function sendCode() {
  state.startMutate.mockImplementation((_email, options) =>
    options.onSuccess({ email: "pat@rpi.edu", resend_after_seconds: 30 }),
  );
  render(<InterestFormPage slug="k3mz8qpt2a" src="tabling-quad" />);
  fireEvent.change(screen.getByLabelText("School email"), {
    target: { value: "pat@rpi.edu" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send code" }));
}

function verify() {
  state.verifyMutate.mockImplementation((_body, options) =>
    options.onSuccess({
      email: "pat@rpi.edu",
      proof: "proof",
      chapter_ids: [],
      prefill: null,
    }),
  );
  sendCode();
  // A paste fills every box, and a full code checks itself.
  fireEvent.paste(screen.getByLabelText("Code, digit 1 of 6"), {
    clipboardData: { getData: () => "123 456" },
  });
}

function fillDetails() {
  fireEvent.change(screen.getByLabelText("First name"), {
    target: { value: "Pat" },
  });
  fireEvent.change(screen.getByLabelText("Last name"), {
    target: { value: "Smith" },
  });
  fireEvent.change(screen.getByLabelText(/Your major/), {
    target: { value: "Physics" },
  });
}

describe("the public interest form in the new look", () => {
  beforeEach(() => {
    state.startMutate.mockReset();
    state.verifyMutate.mockReset();
    state.submitMutate.mockReset();
    state.toast.mockReset();
    state.refetch.mockReset();
    state.form = {
      isPending: false,
      isError: false,
      isFetching: false,
      error: undefined,
      data: FORM,
      refetch: state.refetch,
    };
  });

  it("shows the chapter and asks only for the email until the code is entered", () => {
    render(<InterestFormPage slug="k3mz8qpt2a" src={null} />);
    expect(
      screen.getByRole("heading", { name: "Phi Gamma Delta" }),
    ).toBeTruthy();
    expect(screen.getByLabelText("School email")).toBeTruthy();
    expect(screen.queryByLabelText("First name")).toBeNull();
    expect(screen.queryByText(/Your major/)).toBeNull();
  });

  it("asks for the form with the QR code's label", () => {
    state.asked = [];
    render(<InterestFormPage slug="k3mz8qpt2a" src="tabling-quad" />);
    expect(state.asked).toContain("tabling-quad");
  });

  it("keeps the form on screen when a refetch fails behind it", () => {
    sendCode();
    state.form = {
      isPending: false,
      isError: true,
      isFetching: false,
      error: { status: 500 },
      data: FORM,
      refetch: state.refetch,
    };
    fireEvent.change(screen.getByLabelText("Code, digit 1 of 6"), {
      target: { value: "1" },
    });
    expect(screen.getByLabelText("Code, digit 1 of 6")).toBeTruthy();
  });

  it("offers Try again when the form fails to load, and keeps the 404 notice for a missing form", () => {
    state.form = {
      isPending: false,
      isError: true,
      isFetching: false,
      error: { status: 500 },
      data: undefined,
      refetch: state.refetch,
    };
    const { rerender } = render(
      <InterestFormPage slug="k3mz8qpt2a" src={null} />,
    );
    expect(screen.getByText("Couldn't open the form")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalledTimes(1);

    state.form = {
      isPending: false,
      isError: false,
      isFetching: false,
      error: undefined,
      data: FORM,
      refetch: state.refetch,
    };
    rerender(<InterestFormPage slug="k3mz8qpt2a" src={null} />);
    expect(screen.getByLabelText("School email")).toBeTruthy();
    cleanup();

    state.form = {
      isPending: false,
      isError: true,
      isFetching: false,
      error: new TypeError("Failed to fetch"),
      data: undefined,
      refetch: state.refetch,
    };
    render(<InterestFormPage slug="k3mz8qpt2a" src={null} />);
    expect(screen.getByText("Couldn't open the form")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    cleanup();

    state.form = {
      isPending: false,
      isError: true,
      isFetching: false,
      error: { status: 404 },
      data: undefined,
      refetch: state.refetch,
    };
    render(<InterestFormPage slug="k3mz8qpt2a" src={null} />);
    expect(screen.getByText("This form isn't here")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("takes a send that failed down once the address is changed", () => {
    state.startMutate.mockImplementation((_email, options) =>
      options.onError(new TypeError("Failed to fetch")),
    );
    render(<InterestFormPage slug="k3mz8qpt2a" src="tabling-quad" />);
    const email = screen.getByLabelText("School email");
    fireEvent.change(email, { target: { value: "pta@rpi.edu" } });
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    expect(state.toast).toHaveBeenCalledOnce();
    expect(state.down).not.toHaveBeenCalled();
    fireEvent.change(email, { target: { value: "pat@rpi.edu" } });
    expect(state.down).toHaveBeenCalledOnce();
  });

  it("fixes one digit without losing the rest", () => {
    sendCode();
    fireEvent.paste(screen.getByLabelText("Code, digit 1 of 6"), {
      clipboardData: { getData: () => "12345" },
    });
    // The fourth box held 4: typing 9 over it, with a caret after the 4.
    fireEvent.change(screen.getByLabelText("Code, digit 4 of 6"), {
      target: { value: "49" },
    });
    const boxes = [1, 2, 3, 4, 5].map(
      (at) =>
        (screen.getByLabelText(`Code, digit ${at} of 6`) as HTMLInputElement)
          .value,
    );
    expect(boxes.join("")).toBe("12395");
  });

  it("checks the code once all six boxes are filled", () => {
    verify();
    expect(state.verifyMutate).toHaveBeenCalledWith(
      { email: "pat@rpi.edu", code: "123456" },
      expect.anything(),
    );
    expect(screen.getByLabelText("First name")).toBeTruthy();
  });

  it("moves on as each digit is typed, and back on Backspace", () => {
    sendCode();
    const first = screen.getByLabelText("Code, digit 1 of 6");
    fireEvent.change(first, { target: { value: "4" } });
    const second = screen.getByLabelText("Code, digit 2 of 6");
    expect(document.activeElement).toBe(second);
    expect((first as HTMLInputElement).value).toBe("4");
    fireEvent.keyDown(second, { key: "Backspace" });
    expect(document.activeElement).toBe(first);
    expect((first as HTMLInputElement).value).toBe("");
    expect(state.verifyMutate).not.toHaveBeenCalled();
  });

  it("says a wrong code beside the boxes, and a check that couldn't run in the error toast", () => {
    state.verifyMutate.mockImplementation((_body, options) =>
      options.onError({
        status: 400,
        code: "interest_form.code.invalid",
        message: "That code didn't match.",
      }),
    );
    sendCode();
    const paste = () =>
      fireEvent.paste(screen.getByLabelText("Code, digit 1 of 6"), {
        clipboardData: { getData: () => "123456" },
      });
    paste();
    expect(screen.getByText("That code didn't match.")).toBeTruthy();
    expect(state.toast).not.toHaveBeenCalled();

    state.verifyMutate.mockImplementation((_body, options) =>
      options.onError(new TypeError("Failed to fetch")),
    );
    paste();
    expect(screen.queryByText("That code didn't match.")).toBeNull();
    const said = state.toast.mock.calls[0]![0];
    expect(said).toMatchObject({
      tone: "error",
      line: "Couldn't check the code. No connection.",
    });
    const tries = state.verifyMutate.mock.calls.length;
    act(() => said.retry());
    expect(state.verifyMutate).toHaveBeenCalledTimes(tries + 1);
    expect(state.verifyMutate.mock.lastCall![0]).toEqual({
      email: "pat@rpi.edu",
      code: "123456",
    });
  });

  it("says a form that didn't send in the error toast, and Try again sends it", () => {
    verify();
    fillDetails();
    fireEvent.click(screen.getByLabelText("I agree, and I'm 18 or older"));
    state.submitMutate.mockImplementation((_body, options) =>
      options.onError(new TypeError("Failed to fetch")),
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const said = state.toast.mock.calls[0]![0];
    expect(said).toMatchObject({
      tone: "error",
      line: "Couldn't send the form. No connection.",
    });
    act(() => said.retry());
    expect(state.submitMutate).toHaveBeenCalledTimes(2);
    expect(state.submitMutate.mock.calls[1]![0]).toEqual(
      state.submitMutate.mock.calls[0]![0],
    );
  });

  it("waits before another code can be sent", () => {
    sendCode();
    const resend = screen.getByRole("button", { name: /Send a new code in/ });
    expect((resend as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the consent text above Send and requires the 18+ box", () => {
    verify();
    const consent = screen.getByText(
      (_, node) =>
        node?.tagName === "P" &&
        node.textContent ===
          "By submitting, you share this information with Phi Gamma Delta at RPI so they can contact you about joining.",
    );
    const send = screen.getByRole("button", { name: "Send" });
    expect(
      consent.compareDocumentPosition(send) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fillDetails();
    fireEvent.click(send);
    expect(state.submitMutate).not.toHaveBeenCalled();
    expect(
      screen.getByText("Tick the box to agree before you send."),
    ).toBeTruthy();

    state.submitMutate.mockImplementation((_body, options) =>
      options.onSuccess({ chapter_name: "Phi Gamma Delta", chapters: [] }),
    );
    fireEvent.click(screen.getByLabelText("I agree, and I'm 18 or older"));
    fireEvent.click(send);
    expect(screen.getByText("You're on the list")).toBeTruthy();
    expect(state.submitMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        proof: "proof",
        first_name: "Pat",
        last_name: "Smith",
        answers: { q1: "Physics" },
        source_label: "tabling-quad",
        agree: true,
      }),
      expect.anything(),
    );
  });

  it("goes back to the email step with the reason when the check timed out and keeps every answer", () => {
    verify();
    state.submitMutate.mockImplementation((_body, options) =>
      options.onError({ code: "interest_form.proof.invalid" }),
    );
    fillDetails();
    fireEvent.change(screen.getByLabelText(/Preferred name/), {
      target: { value: "Patty" },
    });
    fireEvent.change(screen.getByLabelText(/Class year/), {
      target: { value: "2029" },
    });
    fireEvent.change(screen.getByLabelText(/Phone/), {
      target: { value: "518-555-0100" },
    });
    fireEvent.change(screen.getByLabelText(/Who referred you/), {
      target: { value: "Jordan" },
    });
    fireEvent.click(screen.getByLabelText("I agree, and I'm 18 or older"));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const emailField = screen.getByLabelText(
      "School email",
    ) as HTMLInputElement;
    expect(emailField.value).toBe("pat@rpi.edu");
    expect(
      screen.getByText(
        "Your check timed out. Send a new code to finish. Your answers are kept.",
      ),
    ).toBeTruthy();

    state.verifyMutate.mockImplementation((_body, options) =>
      options.onSuccess({
        email: "pat@rpi.edu",
        proof: "proof-2",
        chapter_ids: [],
        prefill: {
          first_name: "Different",
          last_name: "Prefill",
          preferred_name: null,
          class_year: 2028,
          phone: "518-555-9999",
        },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    fireEvent.paste(screen.getByLabelText("Code, digit 1 of 6"), {
      clipboardData: { getData: () => "654321" },
    });

    expect(
      (screen.getByLabelText("First name") as HTMLInputElement).value,
    ).toBe("Pat");
    expect((screen.getByLabelText("Last name") as HTMLInputElement).value).toBe(
      "Smith",
    );
    expect(
      (screen.getByLabelText(/Preferred name/) as HTMLInputElement).value,
    ).toBe("Patty");
    expect(
      (screen.getByLabelText(/Class year/) as HTMLInputElement).value,
    ).toBe("2029");
    expect((screen.getByLabelText(/Phone/) as HTMLInputElement).value).toBe(
      "518-555-0100",
    );
    expect(
      (screen.getByLabelText(/Who referred you/) as HTMLInputElement).value,
    ).toBe("Jordan");
    expect(
      (screen.getByLabelText(/Your major/) as HTMLInputElement).value,
    ).toBe("Physics");
    expect(
      (
        screen.getByLabelText(
          "I agree, and I'm 18 or older",
        ) as HTMLInputElement
      ).checked,
    ).toBe(true);

    state.submitMutate.mockReset();
    state.submitMutate.mockImplementation((_body, options) =>
      options.onSuccess({ chapter_name: "Phi Gamma Delta", chapters: [] }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByText("You're on the list")).toBeTruthy();
    expect(state.submitMutate).toHaveBeenCalledTimes(1);
    expect(state.submitMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        proof: "proof-2",
        first_name: "Pat",
        last_name: "Smith",
        preferred_name: "Patty",
        class_year: 2029,
        phone: "518-555-0100",
        referrer: "Jordan",
        answers: { q1: "Physics" },
        agree: true,
      }),
      expect.anything(),
    );
  });

  it("drops the first address's answers when a different address verifies after a timeout", () => {
    verify();
    state.submitMutate.mockImplementation((_body, options) =>
      options.onError({ code: "interest_form.proof.invalid" }),
    );
    fillDetails();
    fireEvent.click(screen.getByLabelText("I agree, and I'm 18 or older"));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    state.startMutate.mockImplementation((_email, options) =>
      options.onSuccess({ email: "alex@rpi.edu", resend_after_seconds: 30 }),
    );
    state.verifyMutate.mockImplementation((_body, options) =>
      options.onSuccess({
        email: "alex@rpi.edu",
        proof: "proof-other",
        chapter_ids: [],
        prefill: null,
      }),
    );
    fireEvent.change(screen.getByLabelText("School email"), {
      target: { value: "alex@rpi.edu" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));
    fireEvent.paste(screen.getByLabelText("Code, digit 1 of 6"), {
      clipboardData: { getData: () => "654321" },
    });

    expect(
      (screen.getByLabelText("First name") as HTMLInputElement).value,
    ).toBe("");
    expect((screen.getByLabelText("Last name") as HTMLInputElement).value).toBe(
      "",
    );
    expect(
      (screen.getByLabelText(/Your major/) as HTMLInputElement).value,
    ).toBe("");
    expect(
      (
        screen.getByLabelText(
          "I agree, and I'm 18 or older",
        ) as HTMLInputElement
      ).checked,
    ).toBe(false);
  });

  it("says when recruitment isn't open, and shows nothing to fill", () => {
    state.form = {
      isPending: false,
      isError: false,
      isFetching: false,
      error: undefined,
      data: { ...FORM, is_open: false },
      refetch: state.refetch,
    };
    render(<InterestFormPage slug="k3mz8qpt2a" src={null} />);
    expect(screen.getByText("Recruitment isn't open")).toBeTruthy();
    expect(screen.queryByLabelText("School email")).toBeNull();
  });
});

/** A council's form (#8802): the same page, with its chapters to tick. */
const COUNCIL = {
  ...FORM,
  kind: "council",
  chapter: { ...FORM.chapter, name: "Interfraternity Council" },
  chapters: [
    { id: "dr", name: "Delta Rho", mark_text: null },
    { id: "lm", name: "Lambda Mu", mark_text: null },
    { id: "zl", name: "Zeta Lambda", mark_text: null },
  ],
  questions: [],
  ask_referrer: false,
};
const tick = (name: string) =>
  screen.getByRole("checkbox", { name: new RegExp(name) }) as HTMLInputElement;

describe("a council's sign-up form", () => {
  const open = (data: object, chapterIds: string[] = []) => {
    state.form = { ...state.form, isError: false, error: undefined, data };
    state.verifyMutate.mockImplementation((_body, options) =>
      options.onSuccess({
        email: "pat@rpi.edu",
        proof: "proof",
        chapter_ids: chapterIds,
        prefill: null,
      }),
    );
    sendCode();
    fireEvent.paste(screen.getByLabelText("Code, digit 1 of 6"), {
      clipboardData: { getData: () => "123456" },
    });
    fireEvent.change(screen.getByLabelText("First name"), {
      target: { value: "Pat" },
    });
    fireEvent.change(screen.getByLabelText("Last name"), {
      target: { value: "Smith" },
    });
  };
  const send = () => {
    fireEvent.click(screen.getByLabelText("I agree, and I'm 18 or older"));
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
  };

  beforeEach(() => {
    state.submitMutate.mockReset();
    state.refetch.mockReset();
  });

  it("sends the chapters ticked, and names them once signed up", () => {
    state.submitMutate.mockImplementation((_body, options) =>
      options.onSuccess({
        chapter_name: "Interfraternity Council",
        chapters: ["Delta Rho", "Zeta Lambda"],
      }),
    );
    open(COUNCIL);
    fireEvent.click(tick("Delta Rho"));
    fireEvent.click(tick("Zeta Lambda"));
    expect(screen.getByText("2 picked")).toBeTruthy();
    send();
    expect(state.submitMutate.mock.calls[0]![0]).toMatchObject({
      chapter_ids: ["dr", "zl"],
    });
    expect(screen.getByText("You're signed up")).toBeTruthy();
    expect(screen.getByText("Zeta Lambda")).toBeTruthy();
  });

  it("starts from what they picked before, less a chapter that left the form", () => {
    open(COUNCIL, ["lm", "gone"]);
    expect(tick("Lambda Mu").checked).toBe(true);
    expect(tick("Delta Rho").checked).toBe(false);
    fireEvent.click(tick("Lambda Mu"));
    send();
    expect(state.submitMutate.mock.calls[0]![0]).toMatchObject({
      chapter_ids: [],
      left_chapter_ids: ["lm"],
    });
  });

  it("goes to the first field that stopped it", () => {
    open(COUNCIL);
    const last = screen.getByLabelText("Last name");
    const first = screen.getByLabelText("First name");
    fireEvent.change(first, { target: { value: "" } });
    send();
    expect(state.submitMutate).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(first);
    fireEvent.change(first, { target: { value: "Pat" } });
    fireEvent.click(screen.getByLabelText("I agree, and I'm 18 or older"));
    last.focus();
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    expect(document.activeElement).toBe(
      screen.getByLabelText("I agree, and I'm 18 or older"),
    );
  });

  it("reads the chapters again when one left meanwhile, and keeps the answers", () => {
    state.submitMutate.mockImplementation((_body, options) =>
      options.onError({
        status: 409,
        code: "interest_form.chapters.changed",
        message: "The chapters on this form changed.",
      }),
    );
    open(COUNCIL);
    fireEvent.click(tick("Delta Rho"));
    send();
    expect(state.refetch).toHaveBeenCalled();
    expect(
      (screen.getByLabelText("First name") as HTMLInputElement).value,
    ).toBe("Pat");
    expect(tick("Delta Rho").checked).toBe(true);
  });

  it("says the day its season opens while it isn't open", () => {
    state.form = {
      ...state.form,
      data: {
        ...COUNCIL,
        is_open: false,
        opens_at: "2099-01-11T15:00:00.000Z",
      },
    };
    render(<InterestFormPage slug="k3mz8qpt2a" src={null} />);
    expect(screen.getByText("Sign-ups aren't open")).toBeTruthy();
    expect(screen.getByText(/They open .*January 11/)).toBeTruthy();
  });
});
