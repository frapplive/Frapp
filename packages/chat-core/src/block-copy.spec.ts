import { describe, expect, it } from "vitest";
import { isMemberNotFound } from "./block-copy";

describe("isMemberNotFound", () => {
  it("is the API's non-member answer and nothing else", () => {
    expect(
      isMemberNotFound({ statusCode: 404, message: "Member not found" }),
    ).toBe(true);
    // A 404 from a route this build expects but the server does not serve.
    expect(isMemberNotFound({ statusCode: 404, message: "Cannot POST" })).toBe(
      false,
    );
    expect(isMemberNotFound({ statusCode: 404 })).toBe(false);
    expect(
      isMemberNotFound({ statusCode: 400, message: "Member not found" }),
    ).toBe(false);
  });
});
