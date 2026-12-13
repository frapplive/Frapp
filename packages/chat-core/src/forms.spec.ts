import { describe, expect, it, vi } from "vitest";
import {
  fetchOwnFormResponse,
  FORM_PAGE_WORDS,
  formAnswerProblems,
  formAnswersForSave,
  formAnswersWithEdits,
  formCardAction,
  formCardButtons,
  formDeadlineLine,
  formOpenRead,
  formOpenReadNote,
  type FormPayload,
  formQuestionCountLine,
  formSendLabel,
  formSentLine,
  readFormPayload,
  saveFormResponse,
} from "./forms";
import { canCloseCard, isCardClosed } from "./card-closing";
import type { FrappApiClient } from "./chat-client";
import type { ChatMessage } from "./types";

const NOW = Date.parse("2026-11-13T12:00:00Z");

const message = (payload: unknown, extra: Partial<ChatMessage> = {}) =>
  ({
    id: "m1",
    sender_id: "u1",
    kind: "form",
    payload,
    is_deleted: false,
    _status: "confirmed",
    ...extra,
  }) as unknown as ChatMessage;

const card: FormPayload = {
  title: "Room picks",
  questions: [
    { id: "name", type: "short_answer", title: "Name", required: true },
    {
      id: "nights",
      type: "checkboxes",
      title: "Nights",
      required: false,
      options: [
        { id: "fri", label: "Friday" },
        { id: "sat", label: "Saturday" },
      ],
    },
    { id: "why", type: "paragraph", title: "Why?", required: false },
  ],
};

describe("forms (#3926 step 3)", () => {
  it("reads a card, skipping a question type it doesn't know", () => {
    const read = readFormPayload(
      message({
        ...card,
        questions: [...card.questions, { id: "x", type: "slider", title: "?" }],
        closed_at: "2026-11-13T00:00:00Z",
      }),
    );
    expect(read?.questions.map((q) => q.id)).toEqual(["name", "nights", "why"]);
    expect(read?.closed_at).toBe("2026-11-13T00:00:00Z");
    expect(readFormPayload(message({ title: "T", questions: [] }))).toBeNull();
    expect(readFormPayload(message(null))).toBeNull();
  });

  it("reads closed and the deadline line as the API does", () => {
    expect(
      isCardClosed({ ...card, closes_at: "2026-11-13T12:00:00Z" }, NOW),
    ).toBe(true);
    expect(formDeadlineLine({ ...card, closed_at: "x" }, NOW)).toBe("Closed");
    expect(formDeadlineLine(card, NOW)).toBeNull();
    expect(
      formDeadlineLine({ ...card, closes_at: "2026-11-14T12:00:00Z" }, NOW),
    ).toMatch(
      /^Closes (today|tomorrow|[A-Z][a-z]+day|[A-Z][a-z]{2} \d+) at \d/,
    );
    expect(formQuestionCountLine(card)).toBe("3 questions");
  });

  it("offers Close form to its creator or a moderator while it is open", () => {
    expect(canCloseCard(message(card), card, "u1", NOW, false)).toBe(true);
    expect(canCloseCard(message(card), card, "u2", NOW, false)).toBe(false);
    expect(canCloseCard(message(card), card, "u2", NOW, true)).toBe(true);
    expect(
      canCloseCard(
        message(card),
        { ...card, closed_at: "x" },
        "u1",
        NOW,
        false,
      ),
    ).toBe(false);
  });

  it("labels the card's button by answered and closed", () => {
    expect(formCardAction(false, false)).toEqual({
      label: "Fill out",
      done: false,
    });
    expect(formCardAction(true, false)).toEqual({
      label: "Edit your answers",
      done: true,
    });
    expect(formCardAction(true, true).label).toBe("View your answers");
    expect(formCardAction(undefined, false).label).toBe("Open");
  });

  it("names a blank required question and an answer too long", () => {
    expect(formAnswerProblems(card.questions, { nights: [] })).toEqual({
      name: "This question is required.",
    });
    expect(
      formAnswerProblems(card.questions, { name: "x".repeat(301) }),
    ).toEqual({ name: "Keep it to 300 characters." });
    expect(formAnswerProblems(card.questions, { name: "Sam" })).toEqual({});
  });

  it("sends trimmed answers, no blanks, checkboxes in the card's order", () => {
    expect(
      formAnswersForSave(card.questions, {
        name: " Sam ",
        nights: ["sat", "fri", "gone"],
        why: "  ",
        removed: "x",
      }),
    ).toEqual({ name: "Sam", nights: ["fri", "sat"] });
  });

  it("reads and saves the viewer's own answers through the API", async () => {
    const response = { answers: { name: "Sam" }, updated_at: "t" };
    const api = {
      GET: vi.fn(async () => ({ data: { response } })),
      PUT: vi.fn(async () => ({ data: response })),
    } as unknown as FrappApiClient;
    await expect(fetchOwnFormResponse(api, "m1")).resolves.toEqual(response);
    await expect(saveFormResponse(api, "m1", { name: "Sam" })).resolves.toEqual(
      response,
    );
    expect(api.PUT).toHaveBeenCalledWith(
      "/v1/channels/messages/{messageId}/form-response",
      {
        params: { path: { messageId: "m1" } },
        body: { answers: { name: "Sam" } },
      },
    );

    const refusing = {
      PUT: vi.fn(async () => ({ error: { message: "This form is closed" } })),
    } as unknown as FrappApiClient;
    await expect(saveFormResponse(refusing, "m1", {})).rejects.toThrow(
      "This form is closed",
    );
  });
});

describe("formOpenRead (#4752)", () => {
  const state = (
    status: "pending" | "error" | "success",
    fetchStatus: "fetching" | "paused" | "idle",
    failureCount: number,
    isFetchedAfterMount: boolean,
  ) => ({ status, fetchStatus, failureCount, isFetchedAfterMount });
  const live = { online: true, gaveUp: false };

  it("holds until a read since the page opened lands", () => {
    expect(formOpenRead(state("success", "fetching", 0, false), live)).toBe(
      "reading",
    );
    expect(formOpenRead(state("success", "idle", 0, true), live)).toBe("read");
    // A background refetch after the read landed doesn't hold it again.
    expect(formOpenRead(state("success", "fetching", 0, true), live)).toBe(
      "read",
    );
  });

  it("doesn't wait on a read the network or a failure holds up", () => {
    // Offline, whether the read is paused or (the phone's offlineFirst) its
    // first attempt hangs.
    for (const fetchStatus of ["paused", "fetching"] as const) {
      expect(
        formOpenRead(state("success", fetchStatus, 0, false), {
          online: false,
          gaveUp: false,
        }),
      ).toBe("offline");
    }
    expect(formOpenRead(state("success", "fetching", 1, false), live)).toBe(
      "unchecked",
    );
    // A failed read is a data-or-error update, but not a read that landed.
    expect(formOpenRead(state("error", "idle", 4, true), live)).toBe(
      "unchecked",
    );
    // Paused while online (the phone waiting for focus) isn't "offline".
    expect(formOpenRead(state("success", "paused", 1, false), live)).toBe(
      "unchecked",
    );
  });

  it("stays unchecked once it gave up, through a read tried again", () => {
    const gaveUp = { online: true, gaveUp: true };
    // Resumed after a pause, or refetched on focus after a failure: the
    // failure count starts again at 0.
    expect(formOpenRead(state("success", "fetching", 0, false), gaveUp)).toBe(
      "unchecked",
    );
    expect(formOpenRead(state("error", "fetching", 0, true), gaveUp)).toBe(
      "unchecked",
    );
    expect(formOpenRead(state("success", "idle", 0, true), gaveUp)).toBe(
      "read",
    );
  });
});

describe("formOpenReadNote (#4752)", () => {
  const at = (loaded: boolean, closed = false, pending = !loaded) => ({
    loaded,
    closed,
    pending,
  });

  it("says why only while the answers may be behind", () => {
    expect(formOpenReadNote("read", at(true))).toBeNull();
    expect(formOpenReadNote("reading", at(true))).toBeNull();
    expect(formOpenReadNote("offline", at(true))).toContain("You're offline");
    expect(formOpenReadNote("offline", at(false))).toContain("load when");
    expect(formOpenReadNote("unchecked", at(true))).toContain(
      "Couldn't check for newer answers",
    );
    expect(formOpenReadNote("unchecked", at(false))).toContain("Trying again");
    // Out of retries with nothing loaded: the page's error and Try again say it.
    expect(formOpenReadNote("unchecked", at(false, false, false))).toBeNull();
  });

  it("says nothing on a closed form once its answers are loaded", () => {
    expect(formOpenReadNote("offline", at(true, true))).toBeNull();
    expect(formOpenReadNote("offline", at(false, true))).toContain("load when");
  });
});

describe("formAnswersWithEdits (#4752)", () => {
  it("lays the member's edits over the saved answers, per question", () => {
    expect(
      formAnswersWithEdits(
        { room: "double", notes: "x", diet: ["veg"] },
        { notes: "y", diet: null },
      ),
    ).toEqual({ room: "double", notes: "y" });
    expect(formAnswersWithEdits(null, { room: "single" })).toEqual({
      room: "single",
    });
  });
});

describe("a form card's buttons (#7590)", () => {
  const base = {
    answered: false as boolean | undefined,
    closed: false,
    confirmed: true,
    takesAnswers: true,
    creator: false,
  };

  it("offers everyone the one button, and Responses only to the creator", () => {
    expect(formCardButtons(base)).toEqual({
      fill: { label: "Fill out", done: false, unmet: null },
      responses: null,
    });
    expect(formCardButtons({ ...base, creator: true }).responses).toEqual({
      label: "Responses",
      unmet: null,
    });
    expect(formCardButtons({ ...base, answered: undefined }).fill.label).toBe(
      "Open",
    );
    expect(
      formCardButtons({ ...base, answered: true, closed: true }).fill,
    ).toEqual({ label: "View your answers", done: true, unmet: null });
  });

  it("holds them while the card sends, and Fill out where nothing is answered", () => {
    const sending = formCardButtons({
      ...base,
      confirmed: false,
      creator: true,
    });
    expect(sending.fill.unmet).toBe(FORM_PAGE_WORDS.notPostedYet);
    expect(sending.responses?.unmet).toBe(FORM_PAGE_WORDS.notPostedYet);
    expect(formCardButtons({ ...base, takesAnswers: false }).fill.unmet).toBe(
      FORM_PAGE_WORDS.cantAnswerHere,
    );
    // What was sent, and a closed form, can still be read there.
    expect(
      formCardButtons({ ...base, takesAnswers: false, answered: true }).fill
        .unmet,
    ).toBeNull();
    expect(
      formCardButtons({ ...base, takesAnswers: false, closed: true }).fill
        .unmet,
    ).toBeNull();
  });

  it("words Send and its toast by whether the answers were sent before", () => {
    expect([formSendLabel(false), formSendLabel(true)]).toEqual([
      "Send",
      "Update answers",
    ]);
    expect([formSentLine(false), formSentLine(true)]).toEqual([
      "Answers sent",
      "Answers updated",
    ]);
  });
});
