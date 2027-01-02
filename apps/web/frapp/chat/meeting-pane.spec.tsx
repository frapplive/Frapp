import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { CHANNEL_MEETING_WORDS } from "@repo/hooks/channel-meeting";
import { inShell, spotOf } from "@/tests/in-shell";
import { MeetingPane } from "./meeting-pane";

/**
 * A channel's next meeting beside its conversation. What it says is the event
 * page's own (`event-agenda.spec.tsx`); this is where its one way on leads.
 */
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../events/event-agenda", () => ({ EventAgenda: () => null }));
vi.mock("@repo/hooks/event-page", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useEventPage: () => ({ status: "gone" }),
}));
afterEach(cleanup);

it("opens the event in the middle from Open in Calendar, with the chat at its side", async () => {
  inShell({
    at: "/chat?channel=c1",
    draw: ({ address }) =>
      address.startsWith("/chat") ? (
        <MeetingPane eventId="e1" />
      ) : (
        <p>{address}</p>
      ),
  });
  await userEvent.click(
    screen.getByRole("button", { name: CHANNEL_MEETING_WORDS.openInCalendar }),
  );
  expect(spotOf(screen.getByText("/events?event=e1"))).toBe("middle");
  expect(
    spotOf(
      screen.getByRole("heading", { name: CHANNEL_MEETING_WORDS.paneTitle }),
    ),
  ).toBe("side");
});
