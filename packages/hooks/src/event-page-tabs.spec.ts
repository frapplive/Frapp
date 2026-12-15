import { describe, expect, it } from "vitest";
import {
  eventPageDefaultTab,
  eventPageTabAddressValue,
  eventPageTabFromAddress,
  eventPageTabs,
} from "./event-page-tabs";

describe("eventPageTabs", () => {
  it("puts the agenda first, then the minutes' tabs, then People", () => {
    expect(
      eventPageTabs({
        agenda: true,
        minutes: ["summary", "notes", "tasks", "people"],
      }),
    ).toEqual(["agenda", "summary", "notes", "tasks", "people"]);
  });

  it("keeps People last where the minutes show readers no attendance", () => {
    expect(
      eventPageTabs({ agenda: true, minutes: ["summary", "notes", "tasks"] }),
    ).toEqual(["agenda", "summary", "notes", "tasks", "people"]);
  });

  it("is Agenda and People before there are minutes, and People alone with no agenda", () => {
    expect(eventPageTabs({ agenda: true, minutes: [] })).toEqual([
      "agenda",
      "people",
    ]);
    expect(eventPageTabs({ agenda: false, minutes: [] })).toEqual(["people"]);
  });
});

describe("the tab the page opens on", () => {
  const withMinutes = eventPageTabs({
    agenda: true,
    minutes: ["summary", "notes", "tasks", "people"],
  });
  const live = eventPageTabs({ agenda: true, minutes: [] });

  it("opens on Summary once there are minutes, else on the agenda", () => {
    expect(eventPageDefaultTab(withMinutes)).toBe("summary");
    expect(eventPageDefaultTab(live)).toBe("agenda");
  });

  it("reads a tab the page shows from the address, and opens on its own for any other", () => {
    expect(eventPageTabFromAddress("tasks", withMinutes)).toBe("tasks");
    expect(eventPageTabFromAddress("agenda", withMinutes)).toBe("agenda");
    expect(eventPageTabFromAddress("tasks", live)).toBe("agenda");
    expect(eventPageTabFromAddress("nonsense", live)).toBe("agenda");
    expect(eventPageTabFromAddress(null, withMinutes)).toBe("summary");
  });

  it("leaves the tab the page opens on out of the address", () => {
    expect(eventPageTabAddressValue("summary", withMinutes)).toBeNull();
    expect(eventPageTabAddressValue("agenda", withMinutes)).toBe("agenda");
    expect(eventPageTabAddressValue("agenda", live)).toBeNull();
    expect(eventPageTabAddressValue("people", live)).toBe("people");
  });
});
