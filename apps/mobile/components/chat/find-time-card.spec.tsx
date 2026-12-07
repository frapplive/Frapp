/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { Alert } from "react-native";
import * as expoRouter from "expo-router";
import { FrappThemeProvider } from "@/lib/theme";
import type { ChatMessage } from "@repo/chat-core/types";

/**
 * The phone's Find a time card (#6335): what it draws, the answers a tap
 * sends, who gets Close and Schedule, Schedule's New event and link, and a
 * scheduled card's View event.
 */

const myPermissions = vi.hoisted(() => ({ current: [] as string[] }));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useMyPermissions: () => ({ data: { permissions: myPermissions.current } }),
  };
});

vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({
    accent: "#DDB844",
    accentPrimary: "#DDB844",
    accentOnPrimary: "#292109",
    accentBorder: "#DDB84466",
  }),
}));

// The New event sheet reads the chapter's roles, types and grants; its own
// spec covers it. Here it is a stand-in whose `onCreated` the test calls.
const eventSheet = vi.hoisted(() => ({
  canCreate: true,
  present: vi.fn(),
}));
vi.mock("@/components/events/new-event-sheet", async () => {
  const { createElement, forwardRef, useImperativeHandle } =
    await import("react");
  return {
    useCanCreateEvents: () => eventSheet.canCreate,
    NewEventSheet: forwardRef(function NewEventSheet(
      props: Record<string, unknown>,
      ref,
    ) {
      useImperativeHandle(ref, () => ({
        present: eventSheet.present,
        dismiss: vi.fn(),
      }));
      return createElement("NewEventSheet", props);
    }),
  };
});

import { FindTimeCard, type FindTimeCardProps } from "./find-time-card";

const VIEWER = "me";
const names: Record<string, string> = {
  u1: "Devin Okafor",
  u2: "Ryan Castellano",
};

const T1 = "2999-01-01T00:00:00.000Z";
const T2 = "2999-01-02T00:00:00.000Z";
const T3 = "2999-01-03T00:00:00.000Z";

function card(
  answers: { user: string; answers: Record<string, string> }[],
  extra: Record<string, unknown> = {},
  senderId = "u9",
): ChatMessage {
  return {
    id: "m1",
    channel_id: "c1",
    sender_id: senderId,
    content: "Formal planning",
    kind: "find_time",
    _status: "confirmed",
    reactions: [],
    sender_blocked: false,
    _blockEvaluated: true,
    payload: {
      title: "Formal planning",
      note: "Pick what works.",
      duration_minutes: 60,
      options: [
        { id: "t1", starts_at: T1 },
        { id: "t2", starts_at: T2 },
        { id: "t3", starts_at: T3 },
      ],
      ...extra,
    },
    actions: answers.map((row, i) => ({
      id: `a${i}`,
      message_id: "m1",
      user_id: row.user,
      action_type: "availability",
      payload: { answers: row.answers },
      created_at: `2026-11-12T10:0${i}:00Z`,
    })),
  } as unknown as ChatMessage;
}

function render(
  message: ChatMessage,
  overrides: Partial<FindTimeCardProps> = {},
): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <FindTimeCard
          message={message}
          viewerId={VIEWER}
          isConfirmed
          nameFor={(id) => names[id] ?? null}
          onAnswer={vi.fn()}
          onCloseFindTime={vi.fn()}
          onSchedule={vi.fn(async () => {})}
          onRetry={vi.fn()}
          onDiscard={vi.fn()}
          onReact={vi.fn()}
          onUnreact={vi.fn()}
          {...overrides}
        />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

const buttons = (tree: ReactTestRenderer, label: string | RegExp) =>
  tree.root.findAll(
    (node) =>
      node.props.accessibilityRole === "button" &&
      typeof node.props.onPress === "function" &&
      typeof node.props.accessibilityLabel === "string" &&
      (typeof label === "string"
        ? node.props.accessibilityLabel === label
        : label.test(node.props.accessibilityLabel)),
  );

/** The answer buttons of one time, by its position: Yes, If needed, No. */
const answersOf = (tree: ReactTestRenderer, index: number) => {
  const yes = buttons(tree, /^Yes for /);
  const maybe = buttons(tree, /^If needed for /);
  const no = buttons(tree, /^No for /);
  return { yes: yes[index]!, maybe: maybe[index]!, no: no[index]! };
};

function text(tree: ReactTestRenderer): string {
  const out: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === "string") out.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object" && "children" in node)
      walk((node as { children: unknown }).children);
  };
  walk(tree.toJSON());
  return out.join(" ");
}

afterEach(() => {
  myPermissions.current = [];
  eventSheet.canCreate = true;
  eventSheet.present.mockClear();
});

describe("FindTimeCard on the phone (#6335)", () => {
  it("draws each time with its counts and who answered what", () => {
    const tree = render(
      card([
        { user: "u1", answers: { t1: "yes", t2: "maybe" } },
        { user: VIEWER, answers: { t1: "yes", t3: "no" } },
      ]),
    );
    const drawn = text(tree);
    expect(drawn).toContain("Find a time · No end date");
    expect(drawn).toContain("Formal planning");
    expect(drawn).toContain("Pick what works.");
    expect(drawn).toContain("Times are in your time zone");
    expect(drawn).toContain("2 yes");
    expect(drawn).toContain("1 if needed");
    expect(drawn).toContain("1 no");
    // "You" first, as a sign-up's holders read.
    expect(drawn).toContain("You and Devin Okafor");
    expect(drawn).toContain("You answered 2 of 3 times");
    expect(drawn).toMatch(/Leading: .* · 2 yes/);
    // The viewer's own answer is marked, and spoken as theirs.
    expect(answersOf(tree, 0).yes.props.accessibilityState.selected).toBe(true);
    expect(answersOf(tree, 0).yes.props.accessibilityLabel).toMatch(
      /, your answer$/,
    );
    expect(answersOf(tree, 1).yes.props.accessibilityState.selected).toBe(
      false,
    );
  });

  it("sends the viewer's whole map on a tap, and a second tap takes it back", () => {
    const onAnswer = vi.fn();
    const tree = render(card([{ user: VIEWER, answers: { t1: "yes" } }]), {
      onAnswer,
    });
    act(() => answersOf(tree, 1).maybe.props.onPress());
    expect(onAnswer).toHaveBeenLastCalledWith("m1", "availability", {
      answers: { t1: "yes", t2: "maybe" },
    });
    // Before the card catches up, the next tap builds on the last one.
    act(() => answersOf(tree, 0).yes.props.onPress());
    expect(onAnswer).toHaveBeenLastCalledWith("m1", "availability", {
      answers: { t2: "maybe" },
    });
  });

  it("takes no answers while the card is unsent or closed", () => {
    const onAnswer = vi.fn();
    const pending = render(card([]), { isConfirmed: false, onAnswer });
    expect(answersOf(pending, 0).yes.props.disabled).toBe(true);
    const closed = render(card([], { closed_at: "2026-11-12T09:00:00Z" }), {
      onAnswer,
    });
    expect(text(closed)).toContain("Find a time · Closed");
    expect(answersOf(closed, 0).yes.props.disabled).toBe(true);
    act(() => answersOf(closed, 0).yes.props.onPress());
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it("offers Close to its organizer while open, never to a member", () => {
    const member = render(card([]));
    expect(buttons(member, "Close")).toHaveLength(0);

    const onCloseFindTime = vi.fn();
    const own = render(card([], {}, VIEWER), { onCloseFindTime });
    act(() => buttons(own, "Close")[0]!.props.onPress());
    expect(onCloseFindTime).toHaveBeenCalledWith("m1");

    myPermissions.current = ["channels:manage"];
    expect(buttons(render(card([])), "Close")).toHaveLength(1);
    // Closed, there is nothing to close.
    expect(
      buttons(
        render(card([], { closed_at: "2026-11-12T09:00:00Z" }, VIEWER)),
        "Close",
      ),
    ).toHaveLength(0);
  });

  it("offers Schedule to an organizer who can make events, on every time", () => {
    expect(buttons(render(card([])), /^Schedule /)).toHaveLength(0);
    // Its creator, but their role can't make events.
    eventSheet.canCreate = false;
    expect(buttons(render(card([], {}, VIEWER)), /^Schedule /)).toHaveLength(0);
    eventSheet.canCreate = true;
    expect(buttons(render(card([], {}, VIEWER)), /^Schedule /)).toHaveLength(3);
    // Closed is the usual moment to schedule.
    expect(
      buttons(
        render(card([], { closed_at: "2026-11-12T09:00:00Z" }, VIEWER)),
        /^Schedule /,
      ),
    ).toHaveLength(3);
    // No host to link the event through, no Schedule.
    expect(
      buttons(
        render(card([], {}, VIEWER), { onSchedule: undefined }),
        /^Schedule /,
      ),
    ).toHaveLength(0);
  });

  // #5388: an archived conversation refuses the link after the event is made,
  // so it offers no Schedule, answer or Close there.
  it("offers no Schedule, answer or Close where the conversation takes no answers", () => {
    const tree = render(card([], {}, VIEWER), { takesAnswers: false });
    expect(buttons(tree, /^Schedule /)).toHaveLength(0);
    expect(answersOf(tree, 0).yes.props.disabled).toBe(true);
    expect(buttons(tree, /^Close /)).toHaveLength(0);
  });

  it("opens New event filled in from the time, then links the event it makes", async () => {
    const onSchedule = vi.fn(async () => {});
    const tree = render(card([], {}, VIEWER), { onSchedule });
    expect(tree.root.findAllByType("NewEventSheet" as never)).toHaveLength(0);
    act(() => buttons(tree, /^Schedule /)[1]!.props.onPress());
    const sheet = tree.root.findByType("NewEventSheet" as never);
    expect(eventSheet.present).toHaveBeenCalledTimes(1);
    const template = sheet.props.template as {
      name: string;
      description: string;
      start: Date;
      end: Date;
    };
    expect(template.name).toBe("Formal planning");
    expect(template.description).toBe("Pick what works.");
    expect(template.start.toISOString()).toBe(T2);
    expect(template.end.toISOString()).toBe("2999-01-02T01:00:00.000Z");
    // No chat card for the event: the Find a time card links to it.
    expect(sheet.props.chat).toBeUndefined();

    await act(async () =>
      (sheet.props.onCreated as (o: unknown) => void)({
        id: "e1",
        name: "Formal planning",
        cardKeptOut: false,
        cardLost: false,
      }),
    );
    expect(onSchedule).toHaveBeenCalledWith("m1", "t2", "e1");
  });

  it("says so when the event can't be linked", async () => {
    const alert = vi.spyOn(Alert, "alert").mockImplementation(() => {});
    const onSchedule = vi.fn(async () => {
      throw new Error("Couldn't link the event to Find a time. Try again.");
    });
    const tree = render(card([], {}, VIEWER), { onSchedule });
    act(() => buttons(tree, /^Schedule /)[0]!.props.onPress());
    const sheet = tree.root.findByType("NewEventSheet" as never);
    await act(async () =>
      (sheet.props.onCreated as (o: unknown) => void)({
        id: "e1",
        name: "Formal planning",
        cardKeptOut: false,
        cardLost: false,
      }),
    );
    expect(alert).toHaveBeenLastCalledWith(
      "Couldn't link the event",
      "Couldn't link the event to Find a time. Try again.",
    );
    // A create whose answer carried no id can't be linked at all.
    await act(async () =>
      (sheet.props.onCreated as (o: unknown) => void)({
        id: null,
        name: "Formal planning",
        cardKeptOut: false,
        cardLost: false,
      }),
    );
    expect(onSchedule).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenLastCalledWith(
      "Couldn't link the event",
      "Formal planning is on the calendar, but Find a time couldn't link to it.",
    );
    alert.mockRestore();
  });

  it("reads Scheduled once linked, with View event and no Schedule", () => {
    const push = vi.mocked(expoRouter.useRouter)().push;
    vi.mocked(push).mockClear();
    const tree = render(
      card(
        [{ user: "u1", answers: { t2: "yes" } }],
        {
          closed_at: "2026-11-13T09:00:00Z",
          scheduled_option_id: "t2",
          event_id: "e1",
        },
        VIEWER,
      ),
    );
    const drawn = text(tree);
    expect(drawn).toContain("Find a time · Scheduled");
    expect(drawn).toMatch(/Scheduled: /);
    expect(drawn).toContain("Scheduled · 1 yes");
    expect(buttons(tree, /^Schedule /)).toHaveLength(0);
    expect(buttons(tree, "Close")).toHaveLength(0);
    act(() => buttons(tree, "View event")[0]!.props.onPress());
    expect(push).toHaveBeenCalledWith({
      pathname: "/event-details",
      params: { id: "e1" },
    });
  });

  it("draws a card it can't read as its title", () => {
    const tree = render({
      ...card([]),
      payload: { title: "Formal planning", options: [] },
    } as unknown as ChatMessage);
    expect(text(tree)).toContain("Malformed Find a time");
  });
});
