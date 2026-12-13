import { describe, expect, it } from "vitest";
import { joinCardModel } from "./join-card";
import { PLAIN_PREVIEW_TITLE, type InvitePreview } from "@/frapp/onboarding/join/invite-preview";

const LIVE: InvitePreview = {
  chapterName: "Northfield",
  mark: "N",
  sharer: "Marcus H.",
  sharerInitials: "MH",
  accent: "#8b8cf6",
  live: true,
};

describe("joinCardModel", () => {
  it("draws a live link's chapter colour, mark and the sharer's initials", () => {
    expect(joinCardModel(LIVE)).toMatchObject({
      title: "Marcus saved you a seat at Northfield",
      line: "frapp.live · your room is waiting",
      outline: false,
      accent: "#8b8cf6",
      mark: "N",
      initials: "MH",
    });
  });

  it("picks text that reads on the chapter's colour", () => {
    expect(joinCardModel({ ...LIVE, accent: "#f5f0e0" }).accentInk).not.toBe("#ffffff");
    expect(joinCardModel({ ...LIVE, accent: "#1a1440" }).accentInk).toBe("#ffffff");
  });

  it("draws a live link nobody shared with no initials", () => {
    const model = joinCardModel({ ...LIVE, sharer: null, sharerInitials: null });
    expect(model.title).toBe("There is a seat for you at Northfield");
    expect(model.initials).toBeNull();
    expect(model.outline).toBe(false);
  });

  it("draws the plain gold house for a dead link or none", () => {
    for (const preview of [{ ...LIVE, live: false }, null]) {
      expect(joinCardModel(preview)).toMatchObject({
        title: PLAIN_PREVIEW_TITLE,
        outline: true,
        mark: null,
        initials: null,
      });
    }
  });
});
