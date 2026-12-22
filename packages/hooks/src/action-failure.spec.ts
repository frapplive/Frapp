import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import {
  editMessage,
  type ChatActionContext,
} from "@repo/chat-core/chat-client";
import {
  COMPOSER_CARD_WORDS,
  COMPOSER_WORDS,
  STATUS_ERROR_COPY,
  UNREACHED_COPY,
} from "@repo/validation";
import { composerCardSendError } from "@repo/chat-core/composer-card";
import {
  cardFailure,
  editFailure,
  failureReason,
  forwardFailure,
  uploadsFailure,
} from "./action-failure";
import {
  errorCopy,
  MemberFacingError,
  SERVER_FAILURE_REASON,
} from "./error-copy";
import {
  FORWARD_FAILED_TITLE,
  FORWARD_REFUSED_BODY,
  FORWARD_UNAVAILABLE_BODY,
} from "./forward-destinations";
import {
  SignedUploadError,
  SignedUploadTimeoutError,
} from "./put-signed-upload";
import { ResumableUploadError } from "./resumable-upload";

const refusal = {
  statusCode: 403,
  message: "You can only edit your own messages",
};

describe("why an action failed (#8544)", () => {
  it("offers another try only where one can work", () => {
    expect(failureReason(refusal)).toEqual({
      reason: "You can only edit your own messages.",
      retry: false,
    });
    expect(failureReason({ statusCode: 503 })).toEqual({
      reason: SERVER_FAILURE_REASON,
      retry: true,
    });
    expect(failureReason({ statusCode: 429, message: "x" }).retry).toBe(true);
    expect(failureReason(new TypeError("Failed to fetch"))).toEqual({
      reason: UNREACHED_COPY,
      retry: true,
    });
    expect(failureReason(new SignedUploadError(413, "big")).retry).toBe(false);
    expect(failureReason(undefined)).toEqual({ reason: "", retry: true });
  });

  it("reads what chat-core's edit really throws, refused or failed", async () => {
    const editAnswered = async (status: number, message?: string) => {
      const ctx = {
        userId: "u1",
        queryClient: new QueryClient(),
        apiClient: {
          PATCH: async () => ({ error: { message }, response: { status } }),
        },
      } as unknown as ChatActionContext;
      return editMessage(ctx, {
        channelId: "c1",
        messageId: "m1",
        content: "x",
      }).then(
        () => null,
        (error: unknown) => editFailure(error),
      );
    };
    expect(await editAnswered(403, refusal.message)).toEqual({
      line: `${COMPOSER_WORDS.editNotSaved}. You can only edit your own messages.`,
      retry: false,
    });
    expect(await editAnswered(503)).toEqual({
      line: `${COMPOSER_WORDS.editNotSaved}. ${SERVER_FAILURE_REASON}`,
      retry: true,
    });
  });

  it("reads a phone write's failure from its cause", () => {
    const thrown = new MemberFacingError("worded", { cause: refusal });
    expect(editFailure(thrown)).toEqual({
      line: `${COMPOSER_WORDS.editNotSaved}. You can only edit your own messages.`,
      retry: false,
    });
  });

  it("says a forward that can't go, and offers another try for the rest", () => {
    expect(forwardFailure({ statusCode: 404 })).toEqual({
      line: FORWARD_UNAVAILABLE_BODY,
      retry: false,
    });
    expect(forwardFailure({ statusCode: 400 })).toEqual({
      line: FORWARD_REFUSED_BODY,
      retry: false,
    });
    expect(forwardFailure({ statusCode: 503 })).toEqual({
      line: `${FORWARD_FAILED_TITLE}. ${SERVER_FAILURE_REASON}`,
      retry: true,
    });
  });

  it("tells a dropped connection from a bug, and a timeout from both", () => {
    const bug = new TypeError("Cannot read properties of undefined");
    expect(failureReason(bug)).toEqual({ reason: "", retry: false });
    const slow = failureReason(new SignedUploadTimeoutError(1));
    expect(slow.reason).toBe(errorCopy(new SignedUploadTimeoutError(1)));
    expect(slow.retry).toBe(true);
  });

  it("reads a video's upload as a photo's", () => {
    expect(failureReason(new ResumableUploadError("network"))).toEqual({
      reason: UNREACHED_COPY,
      retry: true,
    });
    expect(failureReason(new ResumableUploadError("too_large"))).toEqual({
      reason: STATUS_ERROR_COPY[413],
      retry: false,
    });
    expect(failureReason(new ResumableUploadError("rejected")).retry).toBe(
      true,
    );
  });

  it("says why a card didn't send when the write gave a reason", () => {
    expect(cardFailure(new Error("")).line).toBe(
      COMPOSER_CARD_WORDS.couldntSend,
    );
    expect(cardFailure(new Error("That member left the chapter.")).line).toBe(
      `${COMPOSER_CARD_WORDS.couldntSend}. That member left the chapter.`,
    );
  });

  it("offers another try only where sending again could go through (#8279)", () => {
    const refused = composerCardSendError({
      error: "You can't post here",
      cause: { statusCode: 403, message: "You can't post here" },
    });
    expect(cardFailure(refused)).toEqual({
      line: `${COMPOSER_CARD_WORDS.couldntSend}. You can't post here.`,
      retry: false,
    });
    expect(
      cardFailure(
        composerCardSendError({ error: "", cause: { statusCode: 503 } }),
      ).retry,
    ).toBe(true);
    expect(
      cardFailure(
        composerCardSendError({ error: "", cause: { statusCode: 429 } }),
      ).retry,
    ).toBe(true);
    // No answer at all: the network dropped it, so it may go next time.
    expect(cardFailure(new Error("Network")).retry).toBe(true);
  });

  it("counts the uploads that failed, with why when it is one reason", () => {
    const lost = { reason: "", retry: true };
    const refused = { reason: "Too big.", retry: false };
    expect(uploadsFailure([refused, refused], "photo")).toEqual({
      line: "2 photos didn't upload. Too big.",
      retry: false,
    });
    expect(uploadsFailure([lost, refused], "file")).toEqual({
      line: "2 files didn't upload",
      retry: true,
    });
  });
});
