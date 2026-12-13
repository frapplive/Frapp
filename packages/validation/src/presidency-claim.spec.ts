import { describe, expect, it } from "vitest";
import {
  PRESIDENCY_CLAIM_WORDS,
  presidencyClaimLine,
} from "./presidency-claim";

const ok = { pending: false, failed: false };

describe("presidencyClaimLine", () => {
  it("says it is checking while the read is out", () => {
    expect(
      presidencyClaimLine({ pending: true, failed: false, status: undefined }),
    ).toBe(PRESIDENCY_CLAIM_WORDS.checking);
  });

  it("keeps a failed read apart from nobody being eligible", () => {
    expect(
      presidencyClaimLine({ pending: false, failed: true, status: undefined }),
    ).toBe("Couldn't check who can claim it. Retry in a moment.");
    expect(
      presidencyClaimLine({
        ...ok,
        status: { eligible: false, next_role_name: null },
      }),
    ).toBe(
      "No eligible officer role was found. Contact Frapp support to resolve this.",
    );
  });

  it("names the caller's role when they can claim it", () => {
    expect(
      presidencyClaimLine({
        ...ok,
        status: { eligible: true, next_role_name: "Vice President" },
      }),
    ).toBe(
      "As the highest-ranked remaining officer (Vice President), you can claim the presidency now.",
    );
    expect(
      presidencyClaimLine({
        ...ok,
        status: { eligible: true, next_role_name: null },
      }),
    ).toBe("You can claim the presidency now.");
  });

  it("names whose role can claim it when the caller can't", () => {
    expect(
      presidencyClaimLine({
        ...ok,
        status: { eligible: false, next_role_name: "Treasurer" },
      }),
    ).toBe("Only a member holding the Treasurer role can claim it right now.");
  });
});
