import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  FrappClientProvider,
  resetChatHintsForTest,
  seedChatHintForTest,
} from "@repo/hooks";
import { eventWebHref } from "@repo/validation";
import { ChatHintLine } from "./chat-hint-line";

/**
 * The hint under the viewer's own message on the new web chat (#7870), as
 * today's chat draws it (#6299). The card's own behaviour is Ask's, covered
 * in `ask/ask-card.spec.tsx`.
 */
vi.mock("../ask/ask-card", () => ({
  AskAnswerCards: ({ ids }: { ids: readonly string[] }) => (
    <div data-testid="hint-card">{ids.join(",")}</div>
  ),
}));

afterEach(() => resetChatHintsForTest());

const TOMORROW_9PM = (() => {
  const at = new Date();
  at.setDate(at.getDate() + 1);
  at.setHours(21, 0, 0, 0);
  return at.toISOString();
})();

/** A date as the member's own calendar day, `YYYY-MM-DD`. */
function localDay(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

function renderLine(stale = false) {
  const POST = vi.fn(async () => ({ data: {} }));
  render(
    <FrappClientProvider client={{ POST } as never} chapterId="chapter-1">
      <ChatHintLine messageId="m1" stale={stale} />
    </FrappClientProvider>,
  );
  return { POST };
}

const proposed = {
  status: "proposed" as const,
  suggestion: {
    id: "s1",
    new_event: { name: "Cabinet Meeting", start_time: TOMORROW_9PM },
  } as never,
};

describe("ChatHintLine", () => {
  it("draws nothing under a message with no hint", () => {
    renderLine();

    expect(screen.queryByTestId("chat-hint")).toBeNull();
  });

  it("says the event is not on the calendar and offers to make it", () => {
    seedChatHintForTest("m1", proposed);
    renderLine();

    expect(screen.getByTestId("chat-hint").textContent).toContain(
      "No Cabinet Meeting on the calendar tomorrow at 9 PM",
    );
    expect(
      screen.getByRole("button", { name: "Make it an event" }),
    ).toBeTruthy();
  });

  it("draws nothing once the message is deleted or edited", () => {
    seedChatHintForTest("m1", proposed);
    renderLine(true);

    expect(screen.queryByTestId("chat-hint")).toBeNull();
  });

  it("draws Ask's card in its place when asked", () => {
    seedChatHintForTest("m1", proposed);
    renderLine();

    fireEvent.click(screen.getByRole("button", { name: "Make it an event" }));

    expect(screen.getByTestId("hint-card").textContent).toBe("s1");
    expect(screen.queryByTestId("chat-hint")).toBeNull();
  });

  it("dismissing takes the line away and dismisses the waiting card", () => {
    seedChatHintForTest("m1", proposed);
    const { POST } = renderLine();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss hint" }));

    expect(screen.queryByTestId("chat-hint")).toBeNull();
    expect(POST).toHaveBeenCalledWith("/v1/ai/suggestions/{id}/dismiss", {
      params: { path: { id: "s1" } },
      body: {},
    });
  });

  describe("with a weekly card on offer (#6300)", () => {
    const withWeekly = {
      ...proposed,
      weekly: {
        id: "s2",
        new_event: { name: "Cabinet Meeting", start_time: TOMORROW_9PM },
      } as never,
    };

    it("offers Make it weekly beside Make it an event", () => {
      seedChatHintForTest("m1", withWeekly);
      renderLine();

      expect(
        screen.getByRole("button", { name: "Make it weekly" }),
      ).toBeTruthy();
    });

    it("opens the weekly card and dismisses the one-time card", () => {
      seedChatHintForTest("m1", withWeekly);
      const { POST } = renderLine();

      fireEvent.click(screen.getByRole("button", { name: "Make it weekly" }));

      expect(screen.getByTestId("hint-card").textContent).toBe("s2");
      expect(POST).toHaveBeenCalledWith("/v1/ai/suggestions/{id}/dismiss", {
        params: { path: { id: "s1" } },
        body: {},
      });
    });

    it("opening the one-time card dismisses the weekly one", () => {
      seedChatHintForTest("m1", withWeekly);
      const { POST } = renderLine();

      fireEvent.click(screen.getByRole("button", { name: "Make it an event" }));

      expect(screen.getByTestId("hint-card").textContent).toBe("s1");
      expect(POST).toHaveBeenCalledWith("/v1/ai/suggestions/{id}/dismiss", {
        params: { path: { id: "s2" } },
        body: {},
      });
    });

    it("dismissing the line dismisses both cards", () => {
      seedChatHintForTest("m1", withWeekly);
      const { POST } = renderLine();

      fireEvent.click(screen.getByRole("button", { name: "Dismiss hint" }));

      expect(POST).toHaveBeenCalledTimes(2);
    });
  });

  it("offers a to-do as a task, with its due day (#6301)", () => {
    seedChatHintForTest("m1", {
      status: "proposed",
      suggestion: {
        id: "t1",
        kind: "task",
        task: {
          title: "Book the bus",
          due_date: localDay(new Date(TOMORROW_9PM)),
          due_at: null,
        },
      } as never,
    });
    renderLine();

    expect(screen.getByTestId("chat-hint").textContent).toContain(
      "To-do: Book the bus, due tomorrow",
    );
    fireEvent.click(screen.getByRole("button", { name: "Make it a task" }));
    expect(screen.getByTestId("hint-card").textContent).toBe("t1");
  });

  it("offers no weekly card when there is none", () => {
    seedChatHintForTest("m1", proposed);
    renderLine();

    expect(screen.queryByRole("button", { name: "Make it weekly" })).toBeNull();
  });

  it("links an event already on the calendar", () => {
    seedChatHintForTest("m1", {
      status: "on_calendar",
      event: {
        id: "e1",
        name: "Cabinet Meeting",
        start_time: TOMORROW_9PM,
        end_time: TOMORROW_9PM,
      },
    });
    renderLine();

    expect(screen.getByTestId("chat-hint").textContent).toContain(
      "Cabinet Meeting is on the calendar tomorrow at 9 PM",
    );
    expect(
      screen.getByRole("link", { name: "Open" }).getAttribute("href"),
    ).toBe(eventWebHref("e1"));
  });
});
