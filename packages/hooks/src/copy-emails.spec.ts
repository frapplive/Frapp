import { describe, expect, it } from "vitest";
import {
  emailsCopiedLine,
  emailsToCopy,
  memberEmailsToCopy,
} from "./copy-emails";

describe("Copy emails (#8922)", () => {
  it("joins each address once and counts who it left out", () => {
    const emails = memberEmailsToCopy([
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
      off: 0,
    });
    expect(emailsCopiedLine(emails)).toBe(
      "2 emails copied, 1 hidden by Apple, 2 with no email",
    );
  });

  it("leaves out officers who don't share theirs (#8921)", () => {
    const emails = emailsToCopy([
      { email: "ana@example.com", state: "shared" },
      { email: null, state: "off" },
      { email: null, state: "hidden" },
    ]);
    expect(emails.text).toBe("ana@example.com");
    expect(emailsCopiedLine(emails)).toBe(
      "1 email copied, 1 hidden by Apple, 1 not shared",
    );
  });

  it("says only what there is to say", () => {
    expect(emailsCopiedLine({ count: 1, hidden: 0, missing: 0, off: 0 })).toBe(
      "1 email copied",
    );
  });
});
