import { describe, expect, it } from "vitest";
import { directoryEmails, emailsCopiedLine } from "./directory-emails";

describe("directoryEmails (#8922)", () => {
  it("joins each address once and counts who it left out", () => {
    const emails = directoryEmails([
      { email: "ana@example.com" },
      { email: " ben@example.com " },
      { email: "Ana@Example.com" },
      { email: "k7q2@privaterelay.appleid.com" },
      { email: "abc@users.invalid" },
      { email: null },
    ]);
    expect(emails).toEqual({
      text: "ana@example.com, ben@example.com",
      count: 2,
      hidden: 1,
      missing: 2,
    });
    expect(emailsCopiedLine(emails)).toBe(
      "2 emails copied, 1 hidden by Apple, 2 with no email",
    );
  });

  it("says only what there is to say", () => {
    expect(emailsCopiedLine({ count: 1, hidden: 0, missing: 0 })).toBe(
      "1 email copied",
    );
  });
});
