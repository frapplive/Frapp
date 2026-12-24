import { describe, expect, it } from "vitest";
import { START_WORDS } from "@repo/validation";
import { joinCardModel } from "./join-card";
import type { InvitePreview } from "@/frapp/start/invite/invite-preview";

const LIVE: InvitePreview = {
  chapterName: "Kappa Tau Gamma",
  letters: null,
  sharer: "Casey",
  accent: "#8b8cf6",
  members: 48,
  live: true,
};

const lettersOf = (preview: Partial<InvitePreview>) =>
  joinCardModel({ ...LIVE, ...preview }).house?.letters;

describe("joinCardModel", () => {
  it("draws a live link's own house, under the words its page has", () => {
    expect(joinCardModel(LIVE)).toEqual({
      title: START_WORDS.invited("Casey", "Kappa Tau Gamma"),
      line: START_WORDS.inside(48),
      house: { accent: "#8b8cf6", letters: "KTG" },
    });
  });

  it("flies the letters the chapter goes by, Greek ones too", () => {
    expect(lettersOf({ letters: "KTG" })).toBe("KTG");
    expect(lettersOf({ letters: "ΚΤΓ" })).toBe("ΚΤΓ");
  });

  it("flies its initials for letters the font hasn't got, and none for those either", () => {
    expect(lettersOf({ letters: "仮名" })).toBe("KTG");
    expect(lettersOf({ letters: "仮名", chapterName: "仮名" })).toBe("");
  });

  it("is Frapp's gold for a chapter with no colour", () => {
    expect(joinCardModel({ ...LIVE, accent: null }).house?.accent).toBe(
      "#C9A227",
    );
  });

  it("draws a live link nobody shared as the same house", () => {
    const model = joinCardModel({ ...LIVE, sharer: null });
    expect(model.title).toBe(START_WORDS.invitedBy("Kappa Tau Gamma"));
    expect(model.house).not.toBeNull();
  });

  it("draws Frapp's own house for a dead link or none, and names no chapter", () => {
    for (const preview of [{ ...LIVE, live: false }, null])
      expect(joinCardModel(preview)).toEqual({
        title: START_WORDS.invitedToFrapp,
        line: START_WORDS.site,
        house: null,
      });
  });
});
