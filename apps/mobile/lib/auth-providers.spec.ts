import { describe, expect, it } from "vitest";
import { MemberFacingError } from "@repo/hooks/error-copy";
import {
  describeAuthReturnError,
  describeOAuthKickoffError,
  FINISH_FAILED_COPY,
  RETURN_FAILED_COPY,
  IDENTITY_COLLISION_COPY,
  OAUTH_UNAVAILABLE_COPY,
} from "./auth-providers";

describe("describeOAuthKickoffError", () => {
  it("maps a colliding identity back to password or an email code", () => {
    expect(describeOAuthKickoffError({ code: "user_already_exists" })).toBe(
      IDENTITY_COLLISION_COPY,
    );
  });

  it("maps an unconfigured provider to the unavailable copy", () => {
    expect(
      describeOAuthKickoffError({
        message: "Unsupported provider: provider is not enabled",
      }),
    ).toBe(OAUTH_UNAVAILABLE_COPY);
  });
});

describe("never the provider's or the OS's sentence (#3833)", () => {
  it("drops Apple's native sheet error for the start copy", () => {
    expect(
      describeOAuthKickoffError(
        new Error(
          "The operation couldn't be completed. (com.apple.AuthenticationServices.AuthorizationError error 1000.)",
        ),
      ),
    ).toBe("Unable to start sign-in. Retry in a moment.");
  });

  it("keeps the app's own member-facing sentence", () => {
    expect(
      describeOAuthKickoffError(new MemberFacingError(FINISH_FAILED_COPY)),
    ).toBe(FINISH_FAILED_COPY);
  });

  it("never shows GoTrue's sentence for a return it refused", () => {
    expect(
      describeAuthReturnError({ message: "Email link is invalid or has expired" }),
    ).toBe(RETURN_FAILED_COPY);
  });
});
