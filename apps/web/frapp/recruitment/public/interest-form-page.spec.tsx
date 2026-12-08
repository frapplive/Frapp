import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  form: { isPending: false, isError: false, data: undefined as unknown },
  asked: [] as (string | null)[],
}));

const FORM = {
  slug: "k3mz8qpt2a",
  is_open: true,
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
    state.form = { isPending: false, isError: false, data: FORM };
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
    state.form = { isPending: false, isError: true, data: FORM };
    fireEvent.change(screen.getByLabelText("Code, digit 1 of 6"), {
      target: { value: "1" },
    });
    expect(screen.getByLabelText("Code, digit 1 of 6")).toBeTruthy();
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
      options.onSuccess(),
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

  it("goes back to the email step with the reason when the check timed out", () => {
    verify();
    state.submitMutate.mockImplementation((_body, options) =>
      options.onError({ code: "interest_form.proof.invalid" }),
    );
    fillDetails();
    fireEvent.click(screen.getByLabelText("I agree, and I'm 18 or older"));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByLabelText("School email")).toBeTruthy();
    expect(screen.getByText(/Your check timed out/)).toBeTruthy();
  });

  it("says when recruitment isn't open, and shows nothing to fill", () => {
    state.form = {
      isPending: false,
      isError: false,
      data: { ...FORM, is_open: false },
    };
    render(<InterestFormPage slug="k3mz8qpt2a" src={null} />);
    expect(screen.getByText("Recruitment isn't open")).toBeTruthy();
    expect(screen.queryByLabelText("School email")).toBeNull();
  });
});
