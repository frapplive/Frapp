import { describe, expect, it } from "vitest";
import {
  eventPageTabAddressValue,
  eventPageTabFromAddress,
  eventPageTabs,
} from "./event-page-tabs";

describe("eventPageTabs", () => {
  it("is Agenda and People, and People alone with no agenda", () => {
    expect(eventPageTabs({ agenda: true, notes: false })).toEqual([
      "agenda",
      "people",
    ]);
    expect(eventPageTabs({ agenda: false, notes: false })).toEqual(["people"]);
  });

  it("holds the notes of a recording while it is taken", () => {
    expect(eventPageTabs({ agenda: true, notes: true })).toEqual([
      "agenda",
      "notes",
      "people",
    ]);
  });
});

describe("the tab the page opens on", () => {
  const tabs = eventPageTabs({ agenda: true, notes: false });

  it("reads a tab the page shows from the address, and opens on its first for any other", () => {
    expect(eventPageTabFromAddress("people", tabs)).toBe("people");
    expect(eventPageTabFromAddress("notes", tabs)).toBe("agenda");
    expect(eventPageTabFromAddress("nonsense", tabs)).toBe("agenda");
    expect(eventPageTabFromAddress(null, tabs)).toBe("agenda");
  });

  it("leaves the tab the page opens on out of the address", () => {
    expect(eventPageTabAddressValue("agenda", tabs)).toBeNull();
    expect(eventPageTabAddressValue("people", tabs)).toBe("people");
  });
});
