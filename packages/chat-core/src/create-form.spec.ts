import { describe, expect, it, vi } from "vitest";
import { CREATE_CARD_WORDS } from "@repo/validation";
import { createFormOutcome, postFromForm } from "./create-form";

const LOST = "Your task may have been made. Check the board first.";

describe("createFormOutcome", () => {
  it("keeps the form open on a refusal, with its reason", () => {
    expect(createFormOutcome({ ok: false, error: "No seats" }, LOST)).toEqual({
      failure: { line: "No seats", retry: false },
    });
  });

  it("offers another try only where the server's answer allows one", () => {
    const answered = (statusCode: number) =>
      createFormOutcome(
        { ok: false, error: "No", cause: { statusCode } },
        LOST,
      );
    expect(answered(503)).toEqual({ failure: { line: "No", retry: true } });
    expect(answered(403)).toEqual({ failure: { line: "No", retry: false } });
  });

  it("falls back to the shared words when a refusal says nothing", () => {
    expect(createFormOutcome({ ok: false }, LOST)).toEqual({
      failure: { line: CREATE_CARD_WORDS.postFailed, retry: false },
    });
  });

  it("closes quietly when the post landed", () => {
    expect(createFormOutcome({ ok: true }, LOST)).toEqual({
      failure: null,
      lasting: null,
    });
  });

  it("closes and says so when the card was lost", () => {
    expect(
      createFormOutcome({ ok: true, warning: "Made, card missing" }, LOST),
    ).toEqual({ failure: null, lasting: "Made, card missing" });
  });

  it("closes and says so when the answer was lost", () => {
    expect(createFormOutcome({ ok: true, unconfirmed: true }, LOST)).toEqual({
      failure: null,
      lasting: LOST,
    });
    // The write's own words win over the form's.
    expect(
      createFormOutcome(
        { ok: true, unconfirmed: true, warning: "Check the board" },
        LOST,
      ),
    ).toEqual({ failure: null, lasting: "Check the board" });
  });
});

describe("postFromForm", () => {
  const sinks = () => ({ report: vi.fn(), lasting: vi.fn() });

  it("hands back a refusal for the form to keep showing", async () => {
    const out = sinks();
    await expect(
      postFromForm(async () => ({ ok: false, error: "No seats" }), LOST, out),
    ).resolves.toEqual({ line: "No seats", retry: false });
    expect(out.lasting).not.toHaveBeenCalled();
  });

  it("reads a throw as unconfirmed, reports it, and says so until closed", async () => {
    const out = sinks();
    const thrown = new Error("cache bookkeeping");
    await expect(
      postFromForm(
        async () => {
          throw thrown;
        },
        LOST,
        out,
      ),
    ).resolves.toBeNull();
    expect(out.report).toHaveBeenCalledWith(thrown);
    expect(out.lasting).toHaveBeenCalledWith(LOST);
  });

  it("closes quietly when the post landed", async () => {
    const out = sinks();
    await expect(
      postFromForm(async () => ({ ok: true }), LOST, out),
    ).resolves.toBeNull();
    expect(out.report).not.toHaveBeenCalled();
    expect(out.lasting).not.toHaveBeenCalled();
  });
});
