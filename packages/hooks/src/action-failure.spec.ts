import { describe, expect, it } from "vitest";
import { COMPOSER_WORDS, OFFLINE_COPY } from "@repo/validation";
import {
  editFailure,
  failureReason,
  forwardFailure,
  uploadsFailure,
} from "./action-failure";
import { MemberFacingError } from "./error-copy";
import {
  FORWARD_FAILED_TITLE,
  FORWARD_REFUSED_BODY,
  FORWARD_UNAVAILABLE_BODY,
} from "./forward-destinations";
import { SignedUploadError } from "./put-signed-upload";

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
    expect(failureReason({ statusCode: 503 }).retry).toBe(true);
    expect(failureReason({ statusCode: 429, message: "x" }).retry).toBe(true);
    expect(failureReason(new TypeError("Failed to fetch"))).toEqual({
      reason: OFFLINE_COPY,
      retry: true,
    });
    expect(failureReason(new SignedUploadError(413, "big")).retry).toBe(false);
    expect(failureReason(undefined)).toEqual({ reason: "", retry: true });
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
      line: FORWARD_FAILED_TITLE,
      retry: true,
    });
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
