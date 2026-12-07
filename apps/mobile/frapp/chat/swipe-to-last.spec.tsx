import { useEffect, type ElementType, type ReactNode } from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  channels: [] as {
    id: string;
    name: string;
    type: string;
    hidden?: boolean;
    member_ids?: string[];
  }[],
  stored: null as string | null,
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/lib/chat/last-channel", () => ({
  readLastChannel: vi.fn(async () => state.stored),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "u1",
  useActiveChapterId: () => "c1",
  useChannels: () => ({ data: state.channels }),
  useMemberDisplayNames: () => ({
    byId: { u2: "Alice Chen" },
  }),
}));

import { Button, IconButton } from "../ui/button";
import { Header } from "../ui/header";
import { Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { useSwipeToLast } from "./swipe-to-last";

type Pan = {
  config: Record<string, unknown>;
  handlers: Record<string, (...args: unknown[]) => void>;
};

const open = vi.fn<(channelId: string) => void>();
const seen = {
  returnTo: null as ReturnType<typeof useSwipeToLast>["returnTo"],
};
const rowOpen = vi.fn();

function Harness({ children }: { children?: ReactNode }) {
  const swipe = useSwipeToLast(open);
  useEffect(() => {
    seen.returnTo = swipe.returnTo;
  });
  return swipe.area(
    children ?? <Row title="general" onOpen={rowOpen} size="compact" />,
  );
}

let tree: ReactTestRenderer | undefined;

async function draw(children?: ReactNode) {
  await act(async () => {
    tree = create(<Harness>{children}</Harness>);
  });
  // The stored conversation is read when the tab comes into view.
  await act(async () => {
    await Promise.resolve();
  });
}

function pan(): Pan {
  return tree!.root.findByType("GestureDetector" as unknown as ElementType)
    .props.gesture as Pan;
}

function rowPressable(): ReactTestInstance {
  return tree!.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityRole === "button",
  )[0]!;
}

function swipe(translationX: number, during?: () => void) {
  const { handlers } = pan();
  act(() => {
    handlers.onBegin?.({});
    handlers.onStart?.({});
    handlers.onEnd?.({ translationX, velocityX: 0 }, true);
    during?.();
    handlers.onFinalize?.({}, true);
  });
}

beforeEach(() => {
  open.mockClear();
  rowOpen.mockClear();
  seen.returnTo = null;
  state.channels = [
    { id: "ch-general", name: "general", type: "public" },
    { id: "ch-hidden", name: "old", type: "public", hidden: true },
    {
      id: "dm-alice",
      name: "dm-00000000-0000-0000-0000-000000000001",
      type: "DM",
      member_ids: ["u1", "u2"],
    },
  ];
  state.stored = "ch-general";
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

/**
 * The new Frapp's Chat list swipes back to the last conversation (#7155),
 * as today's Chats list does since #6641: Discord's swipe between the
 * channel list and the open channel.
 */
describe("the new Chat list's swipe to the last conversation", () => {
  it("claims only a leftward drag, and gives way to vertical movement", async () => {
    await draw();
    const { config } = pan();
    expect(config.activeOffsetX).toBeLessThan(0);
    expect(config.failOffsetX).toBeGreaterThan(0);
    expect(config.failOffsetY).toEqual([
      expect.any(Number),
      expect.any(Number),
    ]);
    expect(config.enabled).toBe(true);
  });

  it("brings back the last conversation on a swipe left", async () => {
    await draw();
    swipe(-120);
    expect(open.mock.calls).toEqual([["ch-general"]]);
  });

  it("does nothing for a short drag", async () => {
    await draw();
    swipe(-30);
    expect(open).not.toHaveBeenCalled();
  });

  it("is off with no last conversation, or one hidden since", async () => {
    state.stored = null;
    await draw();
    expect(pan().config.enabled).toBe(false);
    expect(seen.returnTo).toBeNull();
    act(() => tree?.unmount());

    state.stored = "ch-hidden";
    await draw();
    expect(pan().config.enabled).toBe(false);
    expect(seen.returnTo).toBeNull();
  });

  it("names its screen-reader action for the conversation", async () => {
    await draw();
    expect(seen.returnTo?.label).toBe("Return to #general");
    act(() => seen.returnTo?.onSelect());
    expect(open.mock.calls).toEqual([["ch-general"]]);
    act(() => tree?.unmount());

    // A direct message goes by the person, as Messages names it.
    state.stored = "dm-alice";
    await draw();
    expect(seen.returnTo?.label).toBe("Return to Alice Chen");
  });

  it("never also opens the row the swipe started on", async () => {
    await draw();
    const row = rowPressable();
    // The row's release reaches JS after the pan's callbacks, on device.
    swipe(-120, () => row.props.onPress());
    expect(open).toHaveBeenCalledTimes(1);
    expect(rowOpen).not.toHaveBeenCalled();

    // The next touch is a plain tap, and it opens its row.
    const { handlers } = pan();
    act(() => {
      handlers.onBegin?.({});
      handlers.onFinalize?.({}, false);
    });
    act(() => rowPressable().props.onPress());
    expect(rowOpen).toHaveBeenCalledTimes(1);
  });

  it("never also presses a heading, a link, a button or the title the swipe started on", async () => {
    const pressed = vi.fn<(what: string) => void>();
    await draw(
      <>
        <Header
          title="Northfield"
          titleLabel="Northfield, the chapter's page"
          onTitle={() => pressed("title")}
          action={
            <IconButton
              symbol="search"
              label="Search"
              onPress={() => pressed("icon")}
            />
          }
        />
        <SectionHeader
          title="Social"
          onFoldedChange={() => pressed("fold")}
          action={
            <LinkButton label="Show all" onPress={() => pressed("link")} />
          }
        />
        <Button label="Try again" onPress={() => pressed("button")} />
      </>,
    );
    const presses = tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          typeof node.props.onPress === "function",
      )
      .map((node) => node.props.onPress as () => void);
    // The title door, its chevron, the icon, the fold and its chevron (if
    // drawn), the link and the button.
    expect(presses.length).toBeGreaterThanOrEqual(5);
    swipe(-120, () => presses.forEach((press) => press()));
    expect(pressed).not.toHaveBeenCalled();

    // A plain tap after it presses as ever.
    const { handlers } = pan();
    act(() => {
      handlers.onBegin?.({});
      handlers.onFinalize?.({}, false);
    });
    act(() => presses.forEach((press) => press()));
    expect(new Set(pressed.mock.calls.map(([what]) => what))).toEqual(
      new Set(["title", "icon", "fold", "link", "button"]),
    );
  });
});
