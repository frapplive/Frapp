import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  findTimeOptionLabel,
  type FindTimeAnswer,
} from "@repo/chat-core/find-times";
import { FindTimeCard } from "./find-time-card";
import { FindTimeScheduleContext } from "../find-time-schedule";

const myPermissions = vi.hoisted(() => ({ current: [] as string[] }));
vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useMyPermissions: () => ({ data: { permissions: myPermissions.current } }),
  };
});

const names: Record<string, string> = {
  u1: "Devin Okafor",
  u2: "Julian Reyes",
  u3: "Ryan Castellano",
  u4: "Moiz Steenhuis",
};
const nameFor = (id: string) => names[id] ?? null;

const OPTIONS = [
  { id: "a", starts_at: "2027-03-04T23:00:00.000Z" },
  { id: "b", starts_at: "2027-03-05T23:00:00.000Z" },
  { id: "c", starts_at: "2027-03-06T23:00:00.000Z" },
];

function card(
  answers: { user: string; answers: Record<string, FindTimeAnswer> }[],
  extra: Record<string, unknown> = {},
  sender = "u9",
): ChatMessage {
  return {
    id: "m1",
    channel_id: "c1",
    sender_id: sender,
    _status: "confirmed",
    is_deleted: false,
    content: "Formal planning",
    kind: "find_time",
    payload: {
      title: "Formal planning",
      note: "Bring the venue quotes",
      duration_minutes: 60,
      options: OPTIONS,
      ...extra,
    },
    actions: answers.map((row, i) => ({
      id: `a${i}`,
      message_id: "m1",
      user_id: row.user,
      action_type: "availability",
      payload: { answers: row.answers },
      created_at: `2026-11-30T10:0${i}:00Z`,
    })),
  } as unknown as ChatMessage;
}

const label = (index: number) =>
  findTimeOptionLabel(OPTIONS[index]!, { duration_minutes: 60 }, Date.now());

function rowOf(index: number) {
  return screen.getByText(label(index)).closest("li")!;
}

describe("FindTimeCard (#6335)", () => {
  it("draws each time in the viewer's zone, with its counts and who said what", () => {
    render(
      <FindTimeCard
        message={card([
          { user: "u1", answers: { a: "yes", b: "maybe" } },
          { user: "u2", answers: { a: "yes", b: "no" } },
          { user: "u3", answers: { a: "yes" } },
          { user: "u4", answers: { a: "yes" } },
          { user: "me", answers: { a: "maybe" } },
        ])}
        viewerId="me"
        nameFor={nameFor}
        isConfirmed
        onAnswer={vi.fn()}
      />,
    );
    expect(screen.getByText("Find a time · No end date")).toBeInTheDocument();
    expect(screen.getByText("Formal planning")).toBeInTheDocument();
    expect(screen.getByText("Bring the venue quotes")).toBeInTheDocument();
    expect(
      screen.getByText(/^Leading: .* · 4 yes, 1 if needed$/),
    ).toBeVisible();
    expect(screen.getByText(/^Times are in your time zone/)).toBeVisible();

    const first = rowOf(0);
    expect(within(first).getByText("4 yes, 1 if needed")).toBeInTheDocument();
    expect(
      within(first).getByText(
        "Yes: Devin Okafor, Julian Reyes, Ryan Castellano and 1 more",
      ),
    ).toBeInTheDocument();
    expect(within(first).getByText("If needed: You")).toBeInTheDocument();
    // An answer nobody gave has no line.
    expect(within(first).queryByText(/^No:/)).toBeNull();
    // The viewer's answer is the pressed one.
    expect(
      within(first).getByRole("button", {
        name: `If needed for ${label(0)}, your answer`,
      }),
    ).toHaveAttribute("aria-pressed", "true");

    expect(within(rowOf(1)).getByText("1 if needed, 1 no")).toBeInTheDocument();
    expect(within(rowOf(2)).getByText("No answers yet")).toBeInTheDocument();
    expect(screen.getByText("You answered 1 of 3 times")).toBeInTheDocument();
  });

  it("sends the viewer's whole map on a tap, and takes an answer back on a second", async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    const { rerender } = render(
      <FindTimeCard
        message={card([])}
        viewerId="me"
        nameFor={nameFor}
        isConfirmed
        onAnswer={onAnswer}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: `Yes for ${label(0)}` }),
    );
    expect(onAnswer).toHaveBeenLastCalledWith("m1", "availability", {
      answers: { a: "yes" },
    });
    // Built on the last tap while the card hasn't caught up.
    await user.click(
      screen.getByRole("button", { name: `No for ${label(1)}` }),
    );
    expect(onAnswer).toHaveBeenLastCalledWith("m1", "availability", {
      answers: { a: "yes", b: "no" },
    });

    rerender(
      <FindTimeCard
        message={card([{ user: "me", answers: { a: "yes", b: "no" } }])}
        viewerId="me"
        nameFor={nameFor}
        isConfirmed
        onAnswer={onAnswer}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: `Yes for ${label(0)}, your answer` }),
    );
    expect(onAnswer).toHaveBeenLastCalledWith("m1", "availability", {
      answers: { b: "no" },
    });
  });

  it("takes no answers before the card reaches the server, or once closed", () => {
    const { rerender } = render(
      <FindTimeCard
        message={card([])}
        viewerId="me"
        nameFor={nameFor}
        isConfirmed={false}
        onAnswer={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: `Yes for ${label(0)}` }),
    ).toBeDisabled();
    rerender(
      <FindTimeCard
        message={card([], { closed_at: "2026-11-30T12:00:00Z" })}
        viewerId="me"
        nameFor={nameFor}
        isConfirmed
        onAnswer={vi.fn()}
      />,
    );
    expect(screen.getByText("Find a time · Closed")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Yes for ${label(0)}` }),
    ).toBeDisabled();
  });

  it("offers Close to its creator and a channels:manage holder only", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = render(
      <FindTimeCard
        message={card([])}
        viewerId="me"
        nameFor={nameFor}
        isConfirmed
        onAnswer={vi.fn()}
        onCloseCard={onClose}
      />,
    );
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();

    rerender(
      <FindTimeCard
        message={card([], {}, "me")}
        viewerId="me"
        nameFor={nameFor}
        isConfirmed
        onAnswer={vi.fn()}
        onCloseCard={onClose}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledWith("m1", "find_time");

    myPermissions.current = ["channels:manage"];
    rerender(
      <FindTimeCard
        message={card([])}
        viewerId="me"
        nameFor={nameFor}
        isConfirmed
        onAnswer={vi.fn()}
        onCloseCard={onClose}
      />,
    );
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
    myPermissions.current = [];
  });

  it("offers Schedule to an organizer who can make events, inside the chat shell", async () => {
    const user = userEvent.setup();
    const schedule = vi.fn();
    const message = card([], {}, "me");
    const draw = (permissions: string[], host = true) => {
      myPermissions.current = permissions;
      const body = (
        <FindTimeCard
          message={message}
          viewerId="me"
          nameFor={nameFor}
          isConfirmed
          onAnswer={vi.fn()}
        />
      );
      return host ? (
        <FindTimeScheduleContext.Provider value={schedule}>
          {body}
        </FindTimeScheduleContext.Provider>
      ) : (
        body
      );
    };

    // The organizer's role can't make events: nothing to schedule with.
    const { rerender } = render(draw([]));
    expect(screen.queryByRole("button", { name: /^Schedule/ })).toBeNull();

    rerender(draw(["events:create", "members:view"]));
    await user.click(
      screen.getByRole("button", { name: `Schedule ${label(1)}` }),
    );
    expect(schedule).toHaveBeenCalledWith(message, "b");

    // Drawn outside the shell (a pin, a search result), there is no editor.
    rerender(draw(["events:create", "members:view"], false));
    expect(screen.queryByRole("button", { name: /^Schedule/ })).toBeNull();
    myPermissions.current = [];
  });

  it("marks the scheduled time and links to its event", () => {
    myPermissions.current = ["events:create", "members:view"];
    render(
      <FindTimeScheduleContext.Provider value={vi.fn()}>
        <FindTimeCard
          message={card(
            [{ user: "u1", answers: { b: "yes" } }],
            {
              closed_at: "2026-11-30T12:00:00Z",
              scheduled_option_id: "b",
              event_id: "ev1",
            },
            "me",
          )}
          viewerId="me"
          nameFor={nameFor}
          isConfirmed
          onAnswer={vi.fn()}
          onCloseCard={vi.fn()}
        />
      </FindTimeScheduleContext.Provider>,
    );
    expect(screen.getByText("Find a time · Scheduled")).toBeInTheDocument();
    expect(screen.getByText(/^Scheduled: /)).toBeInTheDocument();
    expect(within(rowOf(1)).getByText("Scheduled")).toBeInTheDocument();
    expect(within(rowOf(0)).queryByText("Scheduled")).toBeNull();
    // Scheduled once: no more Schedule, and no Close.
    expect(screen.queryByRole("button", { name: /^Schedule/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(screen.getByRole("link", { name: "View event" })).toHaveAttribute(
      "href",
      "/events?event=ev1",
    );
    myPermissions.current = [];
  });
});
