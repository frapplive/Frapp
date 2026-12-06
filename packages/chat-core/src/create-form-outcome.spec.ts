import { describe, expect, it } from "vitest";
import { CREATE_CARD_WORDS } from "@repo/validation";
import { createFormOutcome } from "./create-form-outcome";

const LOST = "Your task may have been made. Check the channel first.";

describe("createFormOutcome", () => {
  it("keeps the form open on a refusal, with its reason", () => {
    expect(createFormOutcome({ ok: false, error: "No seats" }, LOST)).toEqual({
      failure: "No seats",
    });
  });

  it("falls back to the shared words when a refusal says nothing", () => {
    expect(createFormOutcome({ ok: false }, LOST)).toEqual({
      failure: CREATE_CARD_WORDS.postFailed,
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
