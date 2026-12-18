import { describe, expect, it } from "vitest";
import { eventGrantsFor, eventMenuGrantsOf, eventMenuKeys } from "./event-menu";

describe("eventMenuKeys (#7897)", () => {
  it("gives a member only Copy link and Send in chat", () => {
    expect(eventMenuKeys(eventMenuGrantsOf(["members:view"]))).toEqual([
      "copyLink",
      "sendInChat",
    ]);
  });

  it("gives a chair who may make events Duplicate, but no Edit or Delete", () => {
    expect(
      eventMenuKeys(eventMenuGrantsOf(["members:view", "events:create"])),
    ).toEqual(["duplicate", "copyLink", "sendInChat"]);
  });

  it("gives an exec every row, Delete last, and drops Edit where the page draws it", () => {
    const exec = eventMenuGrantsOf(["*"]);
    expect(eventMenuKeys(exec)).toEqual([
      "edit",
      "duplicate",
      "copyLink",
      "sendInChat",
      "delete",
    ]);
    expect(eventMenuKeys(exec, { withEdit: false })).toEqual([
      "duplicate",
      "copyLink",
      "sendInChat",
      "delete",
    ]);
  });

  it("needs members:view beside each grant, as the controller does", () => {
    expect(eventMenuKeys(eventMenuGrantsOf(["events:delete"]))).toEqual([
      "copyLink",
      "sendInChat",
    ]);
  });

  // Paul, 2026-12-16: Charlie made an event on the wrong date and could
  // only Duplicate or Copy link, since the role held events:create alone.
  describe("whoever made the event", () => {
    const member = eventMenuGrantsOf(
      ["members:view", "events:create"],
      "charlie",
    );

    it("gets Edit and Delete on their own event", () => {
      expect(
        eventMenuKeys(eventGrantsFor(member, { created_by: "charlie" })),
      ).toEqual(["edit", "duplicate", "copyLink", "sendInChat", "delete"]);
    });

    it("gets Edit but no Delete once an officer gave it points or Required", () => {
      // Flat, as the event page's read carries it.
      expect(
        eventMenuKeys(
          eventGrantsFor(member, { created_by: "charlie", point_value: 10 }),
        ),
      ).toEqual(["edit", "duplicate", "copyLink", "sendInChat"]);
      // Under attendance, as a Calendar row carries it.
      expect(
        eventMenuKeys(
          eventGrantsFor(member, {
            created_by: "charlie",
            point_value: 0,
            attendance: { required_user_ids: ["dana"] },
          }),
        ),
      ).toEqual(["edit", "duplicate", "copyLink", "sendInChat"]);
    });

    it("gets neither on someone else's", () => {
      expect(
        eventMenuKeys(eventGrantsFor(member, { created_by: "dana" })),
      ).toEqual(["duplicate", "copyLink", "sendInChat"]);
      expect(
        eventMenuKeys(eventGrantsFor(member, { created_by: null })),
      ).toEqual(["duplicate", "copyLink", "sendInChat"]);
    });

    it("still needs members:view, as the controller does", () => {
      const noView = eventMenuGrantsOf(["events:create"], "charlie");
      expect(
        eventMenuKeys(eventGrantsFor(noView, { created_by: "charlie" })),
      ).toEqual(["copyLink", "sendInChat"]);
    });

    it("needs the viewer known", () => {
      const unknown = eventMenuGrantsOf(["members:view"], null);
      expect(
        eventMenuKeys(eventGrantsFor(unknown, { created_by: null })),
      ).toEqual(["copyLink", "sendInChat"]);
    });
  });
});
