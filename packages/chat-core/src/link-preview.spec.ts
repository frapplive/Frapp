import { describe, expect, it } from "vitest";
import { linkPreviewSiteLabel } from "./links";
import { canRemoveLinkPreview } from "./message-actions";
import { linkPreviewOf, normalizeRow, type RawChatMessage } from "./types";

const CARD = {
  url: "https://www.example.com/post",
  title: "A good read",
  site_name: null,
  description: "About it",
  has_image: true,
};

describe("link previews (#4806)", () => {
  it("reads a well-formed card and refuses one it can't draw", () => {
    expect(linkPreviewOf(CARD)).toEqual(CARD);
    expect(linkPreviewOf({ ...CARD, title: "" })).toBeNull();
    expect(linkPreviewOf({ ...CARD, url: "javascript:alert(1)" })).toBeNull();
    expect(linkPreviewOf("nope")).toBeNull();
    expect(linkPreviewOf(null)).toBeNull();
  });

  it("drops the card from a deleted row", () => {
    const row = {
      id: "m1",
      channel_id: "c1",
      sender_id: "u1",
      content: "https://www.example.com/post",
      created_at: "2026-11-30T12:00:00.000Z",
      link_preview: CARD,
    } as RawChatMessage;
    expect(normalizeRow(row).link_preview).toEqual(CARD);
    expect(normalizeRow({ ...row, is_deleted: true }).link_preview).toBeNull();
  });

  it("names the site, or the host without www", () => {
    expect(linkPreviewSiteLabel(CARD)).toBe("example.com");
    expect(linkPreviewSiteLabel({ ...CARD, site_name: "Example" })).toBe(
      "Example",
    );
  });

  it("offers Remove preview to the sender of a carded message only", () => {
    expect(
      canRemoveLinkPreview({ sender_id: "u1", link_preview: CARD }, "u1"),
    ).toBe(true);
    expect(
      canRemoveLinkPreview({ sender_id: "u1", link_preview: CARD }, "u2"),
    ).toBe(false);
    expect(
      canRemoveLinkPreview({ sender_id: "u1", link_preview: null }, "u1"),
    ).toBe(false);
    expect(
      canRemoveLinkPreview({ sender_id: null, link_preview: CARD }, null),
    ).toBe(false);
  });
});
