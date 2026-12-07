import { describe, expect, it, vi } from "vitest";
import { CREATE_CARD_WORDS } from "@repo/validation";
import {
  checkTaskDraft,
  createFormOutcome,
  emptyTaskDraft,
  postFromForm,
} from "./create-form";

const LOST = "Your task may have been made. Check the board first.";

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

describe("postFromForm", () => {
  const sinks = () => ({ report: vi.fn(), lasting: vi.fn() });

  it("hands back a refusal for the form to keep showing", async () => {
    const out = sinks();
    await expect(
      postFromForm(async () => ({ ok: false, error: "No seats" }), LOST, out),
    ).resolves.toBe("No seats");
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

describe("checkTaskDraft", () => {
  it("needs a name, then someone it's for", () => {
    expect(checkTaskDraft(emptyTaskDraft())).toEqual({
      ok: false,
      problem: CREATE_CARD_WORDS.needsTaskName,
    });
    expect(checkTaskDraft({ ...emptyTaskDraft(), title: "   " })).toMatchObject(
      { problem: CREATE_CARD_WORDS.needsTaskName },
    );
    expect(
      checkTaskDraft({ ...emptyTaskDraft(), title: "Book the venue" }),
    ).toEqual({ ok: false, problem: CREATE_CARD_WORDS.needsAssignee });
  });

  it("posts what /task makes, the name trimmed", () => {
    expect(
      checkTaskDraft({
        title: "  Book the venue ",
        assigneeId: "u2",
        due: "2026-12-20",
      }),
    ).toEqual({
      ok: true,
      input: {
        title: "Book the venue",
        assignee_id: "u2",
        due_date: "2026-12-20",
      },
    });
  });
});
