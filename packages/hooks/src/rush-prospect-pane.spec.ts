import { describe, expect, it } from "vitest";
import { localIsoDate } from "@repo/formatting";
import { RUSH_CONTACT_KIND_LABELS, RUSH_CONTACT_KINDS } from "@repo/validation";
import { RUSH_CONTACT_KIND_OPTIONS, rushTodayKey } from "./rush-prospect-pane";

/** The pure parts web's prospect pane and the phone's prospect screen share. */

describe("rushTodayKey and RUSH_CONTACT_KIND_OPTIONS", () => {
  it("is today on this device", () => {
    expect(rushTodayKey()).toBe(localIsoDate(new Date()));
  });

  it("offers every kind by its label, in order", () => {
    expect(RUSH_CONTACT_KIND_OPTIONS).toEqual(
      RUSH_CONTACT_KINDS.map((kind) => ({
        value: kind,
        label: RUSH_CONTACT_KIND_LABELS[kind],
      })),
    );
  });
});
