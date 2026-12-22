import { describe, expect, it } from "vitest";
import { inviteMenuActions } from "./use-invites";

describe("inviteMenuActions", () => {
  it("offers link and revoke on a pending link, and Send again only with an address", () => {
    expect(inviteMenuActions({ status: "pending", email: null })).toEqual([
      "link",
      "revoke",
    ]);
    expect(inviteMenuActions({ status: "pending", email: "a@x.edu" })).toEqual([
      "link",
      "again",
      "revoke",
    ]);
  });

  it("offers only Send again on an expired emailed invite, and nothing once joined", () => {
    expect(inviteMenuActions({ status: "expired", email: "a@x.edu" })).toEqual([
      "again",
    ]);
    expect(inviteMenuActions({ status: "expired", email: null })).toEqual([]);
    expect(inviteMenuActions({ status: "joined", email: "a@x.edu" })).toEqual(
      [],
    );
  });
});
