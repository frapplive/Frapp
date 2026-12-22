import { describe, expect, it } from "vitest";
import { joinCardModel } from "./join-card";
import {
  PLAIN_PREVIEW_TITLE,
  type InvitePreview,
} from "@/frapp/onboarding/join/invite-preview";

const LIVE: InvitePreview = {
  chapterName: "Northfield",
  mark: "N",
  sharer: "Marcus H.",
  accent: "#8b8cf6",
  live: true,
  house: { home: 30, total: 47, yours: "seat" },
};

describe("joinCardModel", () => {
  it("draws a live link's chapter colour, mark and who is home", () => {
    expect(joinCardModel(LIVE)).toMatchObject({
      title: "Marcus saved you a seat at Northfield",
      line: "frapp.live · your room is waiting",
      plain: false,
      accent: "#8b8cf6",
      mark: "N",
      house: { home: 30, total: 47, yours: "seat" },
    });
  });

  it("picks text that reads on the chapter's colour", () => {
    expect(joinCardModel({ ...LIVE, accent: "#f5f0e0" }).accentInk).toBe(
      "#292109",
    );
    expect(joinCardModel({ ...LIVE, accent: "#1a1440" }).accentInk).toBe(
      "#f5f5f5",
    );
  });

  it("draws a live link nobody shared as the same house", () => {
    const model = joinCardModel({ ...LIVE, sharer: null });
    expect(model.title).toBe("There is a seat for you at Northfield");
    expect(model.plain).toBe(false);
    expect(model.house).not.toBeNull();
  });

  it("draws the empty house for a dead link or none", () => {
    for (const preview of [{ ...LIVE, live: false }, null]) {
      expect(joinCardModel(preview)).toMatchObject({
        title: PLAIN_PREVIEW_TITLE,
        plain: true,
        mark: null,
        house: null,
      });
    }
  });
});
