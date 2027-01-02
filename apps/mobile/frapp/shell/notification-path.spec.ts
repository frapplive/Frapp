import { describe, expect, it } from "vitest";
import type { NotificationDestination } from "@repo/hooks/notification-rows";
import { DESTINATIONS } from "@/test/notifications-told";
import { moveScreenFor } from "./move-screen";
import { notificationPath, screensOf } from "./notification-path";
import { SHELL_PATHS, settingsPageRoute } from "./places";

/** The screen a path comes up as, by the name the recorder is told. */
function screenAt(path: string): string {
  const [pathname = "", query] = path.split("?");
  const params = Object.fromEntries(new URLSearchParams(query));
  return moveScreenFor([pathname.slice(1)], pathname, params).screen;
}

const isPromised = (opens: NotificationDestination, screen: string) =>
  screensOf(opens).some(
    (each) => screen === each || screen.startsWith(`${each}/`),
  );

describe("the screens a notification promises", () => {
  it.each(DESTINATIONS)("holds the one the phone opens for %o", (opens) => {
    const path = notificationPath(opens);
    expect(path).not.toBeNull();
    expect(isPromised(opens, screenAt(path!))).toBe(true);
  });

  it.each([
    ["the list it was in", "notifications"],
    ["Chat", "chat"],
    ["an event's edit", "event-edit/id"],
  ])("holds nothing else: %s", (_name, screen) => {
    expect(isPromised({ to: "event", eventId: "e1" }, screen)).toBe(false);
  });

  it("holds no other page of Settings than its own", () => {
    const pages = DESTINATIONS.filter((opens) =>
      notificationPath(opens)?.startsWith(SHELL_PATHS.settingsPage),
    );
    expect(pages.map(({ to }) => to)).toEqual([
      "reports",
      "school-and-council",
      "service-review",
      "card-channel",
      "billing",
      "role",
    ]);
    for (const opens of pages) {
      const other = settingsPageRoute({ id: "members" });
      expect(isPromised(opens, screenAt(other))).toBe(false);
      for (const each of pages) {
        const holds = isPromised(opens, screenAt(notificationPath(each)!));
        expect(holds, `${opens.to} holds ${each.to}'s`).toBe(each === opens);
      }
    }
  });

  it("opens who asked to join a council over its members, not Invited (#9332)", () => {
    expect(notificationPath({ to: "join-requests" })).toBe(
      "/directory?list=actives",
    );
  });

  // The phone's own shortcuts (#8153): the recorder tells them.
  it("doesn't hold Calendar for minutes that name no event", () => {
    const opens = { to: "minutes", meetingId: "m1", suggested: false } as const;
    expect(isPromised(opens, screenAt(notificationPath(opens)!))).toBe(false);
  });
});
