import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  useHanukkahCandlesOn,
  useHolidayFlairOn,
} from "@/components/chat/holiday-flair";
import { CHAT_DENSITY_STORAGE_KEY } from "@repo/chat-core/density";
import {
  FrappClientProvider,
  memberHashHue,
  resetChatHintsForTest,
  seedChatHintForTest,
} from "@repo/hooks";
import {
  resetChatDensityForTests,
  setChannelDensity,
  setChatDensity,
} from "@/lib/chat/chat-density";
import { MessageItem, type MessageItemProps } from "./message-item";
import { reactionActionType, type ChatMessage } from "@repo/chat-core/types";
import { UNAVAILABLE_QUOTE } from "./reply-quote";
import { reducer } from "@/lib/hooks/use-toast";
import { NOBODY_BLOCKED, blockState } from "@/tests/block-list";
import { SYSTEM_SENDER_ID } from "@repo/validation";

// The real list resolves signed URLs through `useFrappClient`, a provider this
// suite does not stand up; a stand-in is enough to say where the list sits.
const attachmentProps = vi.hoisted(() => [] as Record<string, unknown>[]);
// The inline editor is Tiptap, whose view draws no document in jsdom: the
// shared stub keeps the row's contract with it on a textarea (its `@Jane
// Doe` reads as a pick, #3835).
vi.mock("./inline-message-editor", async () => ({
  InlineMessageEditor: (await import("@/tests/inline-editor-stub"))
    .StubInlineEditor,
}));

// The row imports the editor twice (`deferred-inline-editor`'s load and its
// preload). vitest hands the real module to a second import from the same
// importer that starts while the first is inside the mock, and a slow async
// factory widens that window (#6585, #6617, where the Ask card's event form
// was hit). Settling the mock first shrinks it to a few microtasks.
beforeAll(async () => {
  await import("./inline-message-editor");
});
vi.mock("./message-attachments", () => ({
  MessageAttachments: (props: Record<string, unknown>) => {
    attachmentProps.push(props);
    return <ul data-testid="attachments" />;
  },
}));

/**
 * `spec/ui/design-system/components.md` §11 specifies the author line as the
 * name then the time, beside an initials avatar. Until display-name resolution
 * landed this row rendered `Member 2f4a1c` with a uuid-derived avatar, so these
 * assert the resolved rendering and keep the truncated id as the degraded case
 * only.
 */
const VIEWER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "msg-1",
    channel_id: "chan-1",
    sender_id: OTHER,
    author_name: null,
    author_avatar_path: null,
    author_external_id: null,
    content: "hello",
    kind: "text",
    payload: null,
    reply_to_id: null,
    is_pinned: false,
    pinned_at: null,
    edited_at: null,
    is_deleted: false,
    created_at: new Date(2026, 7, 16, 17, 9).toISOString(),
    client_message_id: "client-1",
    attachment_count: 0,
    mentions: [],
    reactions: {},
    actions: [],
    _status: "confirmed",
    ...overrides,
  } as ChatMessage;
}

type NameResolver = (id: string) => string | null;

const nameFor: NameResolver = (id) => (id === OTHER ? "Alice Chen" : null);

function renderItem(msg: ChatMessage, resolver: NameResolver = nameFor) {
  return render(
    <div role="list">
      <MessageItem
        blockState={NOBODY_BLOCKED}
        message={msg}
        viewerId={VIEWER}
        showHeader
        nameFor={resolver}
        onReact={vi.fn()}
        onUnreact={vi.fn()}
        isTapRevealed={false}
        onToggleTapReveal={vi.fn()}
      />
    </div>,
  );
}

function renderItemWithProps(overrides: Partial<MessageItemProps> = {}) {
  return render(
    <div role="list">
      <MessageItem
        blockState={NOBODY_BLOCKED}
        message={message()}
        viewerId={VIEWER}
        showHeader
        nameFor={nameFor}
        onReact={vi.fn()}
        onUnreact={vi.fn()}
        isTapRevealed={false}
        onToggleTapReveal={vi.fn()}
        {...overrides}
      />
    </div>,
  );
}

/**
 * Save, Remind me, Flag, Edit and Delete live in the row's More menu, not on
 * the action bar (#6637). Opens it and chooses `name`.
 */
async function chooseFromMore(
  name: string | RegExp,
  user: ReturnType<typeof userEvent.setup> = userEvent.setup(),
) {
  await user.click(screen.getByRole("button", { name: "More actions" }));
  await user.click(await screen.findByRole("menuitem", { name }));
}

/**
 * The More menu's top-level items, in order, or `[]` where the row draws no
 * More at all; closes the menu again. A "not offered" check reads this rather
 * than the bar's buttons, which no longer hold these actions (#6637) and so
 * would pass whether or not the action leaked into the menu.
 */
async function moreItems(): Promise<string[]> {
  const more = screen.queryByRole("button", { name: "More actions" });
  if (!more) return [];
  const user = userEvent.setup();
  await user.click(more);
  await screen.findAllByRole("menuitem");
  const names = screen
    .getAllByRole("menuitem")
    .map((item) => item.textContent ?? "");
  await user.keyboard("{Escape}");
  return names;
}

describe("MessageItem author rendering", () => {
  it("renders the resolved display name", () => {
    renderItem(message());

    expect(screen.getByText("Alice Chen")).toBeInTheDocument();
    expect(screen.queryByText(/^Member /)).not.toBeInTheDocument();
  });

  it("derives the avatar from the name, not the uuid", () => {
    renderItem(message());

    expect(screen.getByText("AC")).toBeInTheDocument();
    expect(screen.queryByText("22")).not.toBeInTheDocument();
  });

  it("falls back to a truncated id when the sender is unresolvable", () => {
    renderItem(message(), () => null);

    expect(screen.getByText("Member 222222")).toBeInTheDocument();
  });

  // #6127: rows painted from the device cache before the roster answers.
  it("draws a name placeholder, not the id, while the roster loads", () => {
    renderItemWithProps({ nameFor: () => null, rosterLoading: true });

    expect(screen.queryByText(/^Member /)).not.toBeInTheDocument();
    expect(screen.queryByText("22")).not.toBeInTheDocument();
    expect(screen.getByText("Loading name")).toBeInTheDocument();
    expect(
      document.querySelector('[data-slot="name-placeholder"]'),
    ).not.toBeNull();
  });

  it("keeps You on the viewer's own row while the roster loads, with no id initials", () => {
    renderItemWithProps({
      message: message({ sender_id: VIEWER }),
      nameFor: () => null,
      rosterLoading: true,
    });

    expect(screen.queryByText("Loading name")).not.toBeInTheDocument();
    expect(screen.queryByText("11")).not.toBeInTheDocument();
  });

  it("draws a name the loading roster already has", () => {
    renderItemWithProps({ rosterLoading: true });

    expect(screen.getByText("Alice Chen")).toBeInTheDocument();
    expect(screen.queryByText("Loading name")).not.toBeInTheDocument();
  });

  it("falls back to the truncated id once the roster has loaded or failed", () => {
    renderItemWithProps({ nameFor: () => null, rosterLoading: false });

    expect(screen.getByText("Member 222222")).toBeInTheDocument();
    expect(screen.queryByText("Loading name")).not.toBeInTheDocument();
  });

  it("treats an empty resolved name as unresolvable rather than blank", () => {
    // users.display_name is NOT NULL DEFAULT '', so '' is the real missing case.
    renderItem(message(), () => "");

    expect(screen.getByText("Member 222222")).toBeInTheDocument();
  });

  it("names the system actor Frapp, not a truncated id (#3347)", () => {
    // `SYSTEM_SENDER_ID`: on no roster, so the resolver misses it as it would
    // here. The chapter welcome post used to read "Member 000000" beside "00".
    renderItem(
      message({ sender_id: "00000000-0000-0000-0000-000000000000" }),
      () => null,
    );

    expect(screen.getByText("Frapp")).toBeInTheDocument();
    expect(screen.queryByText(/^Member /)).not.toBeInTheDocument();
    // The crest takes the avatar (#3357); no letter tile from either the id
    // ("00") or the name ("F").
    expect(screen.queryByText("00")).not.toBeInTheDocument();
    expect(screen.queryByText("F")).not.toBeInTheDocument();
  });

  it("says 'You' on the viewer's own card", () => {
    // A card starts a run, so it carries the author line whoever sent it.
    renderItem(message({ sender_id: VIEWER, kind: "announcement" }));

    expect(screen.getByText("You")).toBeInTheDocument();
  });
});

/**
 * The compact layout `components.md` §11 specs (owner decision 2026-09-29,
 * #2873): no bubble, one shape for every row, and whose message it is carried
 * by the author line rather than by a side and a fill.
 */
// Frapp's own posts (the welcome, poll results, the audit bridge) wear the
// crest rather than initials (#3347). Radix renders the <img> only once it
// loads, which jsdom never does, so the tile is read off the avatar root.
describe("MessageItem system post avatar", () => {
  it("marks the system sender's avatar as the crest, on its own field", () => {
    const { container } = renderItem(
      message({ sender_id: SYSTEM_SENDER_ID, kind: "system_audit" }),
      () => null,
    );

    const avatar = container.querySelector("[data-system-avatar]");
    expect(avatar).not.toBeNull();
    expect((avatar as HTMLElement).style.backgroundColor).toBe(
      "rgb(26, 26, 26)",
    );
    // jsdom never loads the image, so this is the fallback Radix draws until
    // it does: the crest's field, never the id-prefix initials "00".
    expect(avatar?.textContent).toBe("");
    expect(screen.queryByText("00")).not.toBeInTheDocument();
  });

  it("draws an audit entry as a line: shield in the gutter, no author line", () => {
    const { container } = renderItem(
      message({
        sender_id: SYSTEM_SENDER_ID,
        author_name: "Frapp",
        kind: "system_audit",
        content: "chapter_profile_updated",
        client_message_id: "audit:a1",
        payload: {
          action: "chapter_profile_updated",
          actor_user_id: OTHER,
          diff: { accent_color: { from: "#000", to: "#fff" } },
        },
      }),
    );

    expect(container.querySelector("[data-system-avatar]")).toBeNull();
    expect(screen.queryByText("Frapp")).not.toBeInTheDocument();
    expect(screen.getByText("Alice Chen")).toBeInTheDocument();
    expect(container.textContent).toContain("updated the chapter profile");
  });

  it("leaves a member's avatar alone", () => {
    const { container } = renderItem(message());

    expect(container.querySelector("[data-system-avatar]")).toBeNull();
  });
});

describe("MessageItem compact layout (#2873)", () => {
  function bodyOf(container: HTMLElement): HTMLElement {
    const found = container.querySelector<HTMLElement>(
      '[data-slot="message-body"]',
    );
    if (!found) throw new Error("no message body rendered");
    return found;
  }

  function authorLine(container: HTMLElement): HTMLElement | null {
    return container.querySelector<HTMLElement>('[data-slot="author-line"]');
  }

  it("draws no bubble around anyone's message", () => {
    for (const sender of [VIEWER, OTHER]) {
      const { container, unmount } = renderItem(message({ sender_id: sender }));
      const className = bodyOf(container).className;

      // Every one of these was the bubble: its two fills, its hairline, its
      // radius and its padding.
      for (const bubbleClass of [
        "bg-card",
        "bg-primary",
        "border",
        "rounded-[18px]",
        "px-4",
      ]) {
        expect(className, `${sender} ${bubbleClass}`).not.toContain(
          bubbleClass,
        );
      }
      expect(className, sender).toContain("text-foreground");
      unmount();
    }
  });

  it("gives the viewer's own row the same avatar and author line as anyone's", () => {
    const { container } = renderItem(message({ sender_id: VIEWER }));

    expect(authorLine(container)).not.toBeNull();
    expect(screen.getByText("You")).toBeInTheDocument();
    // The avatar is drawn for the viewer too; its initials come from the
    // uuid slice when the roster has no name for them.
    expect(screen.getByText("11")).toBeInTheDocument();
  });

  it("draws no name in the chapter accent, the viewer's own included", () => {
    const own = renderItem(message({ sender_id: VIEWER }));
    const you = screen.getByText("You");
    expect(you.className).toContain("text-foreground");
    expect(you.className).not.toContain("text-accent-text");
    own.unmount();

    renderItem(message({ sender_id: OTHER }));
    const name = screen.getByText("Alice Chen");
    expect(name.className).toContain("text-foreground");
    expect(name.className).not.toContain("text-accent-text");
  });

  it("paints every author's name in their role color, the viewer's too (#3485)", () => {
    const other = renderItemWithProps({
      message: message({ sender_id: OTHER }),
      authorColor: "#6FD08C",
    });
    expect(screen.getByText("Alice Chen")).toHaveStyle({ color: "#6FD08C" });
    other.unmount();

    renderItemWithProps({
      message: message({ sender_id: VIEWER }),
      authorColor: "#6FD08C",
    });
    expect(screen.getByText("You")).toHaveStyle({ color: "#6FD08C" });
  });

  it("tints the author's initials in their name's color, else their hashed hue (#3860)", () => {
    const officer = renderItemWithProps({
      message: message({ sender_id: OTHER }),
      authorColor: "#6FD08C",
    });
    expect(
      officer.container
        .querySelector("[data-avatar-tint]")
        ?.getAttribute("data-avatar-tint"),
    ).toBe("#6FD08C");
    officer.unmount();

    const { container } = renderItem(message({ sender_id: OTHER }));
    expect(
      container
        .querySelector("[data-avatar-tint]")
        ?.getAttribute("data-avatar-tint"),
    ).toBe(memberHashHue(OTHER));
  });

  it("puts the time of day on the author line, never the date", () => {
    const { container } = renderItem(message());
    const line = authorLine(container)!;
    const time = line.querySelector("time")!;

    expect(time.textContent).toBe(
      new Date(2026, 7, 16, 17, 9).toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      }),
    );
    // `formatClock` printed "Aug 16, 5:09 PM" on every author line.
    expect(line.textContent).not.toMatch(/Aug|16,/);
  });

  it("shows the whole date and time when a time is hovered (#6325)", () => {
    const full = new Date(2026, 7, 16, 17, 9)
      .toLocaleString(undefined, {
        month: "long",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
      .replace(/\u202f/g, " ");
    const header = renderItem(message());
    expect(authorLine(header.container)!.querySelector("time")!.title).toBe(
      full,
    );
    header.unmount();

    const { container } = renderItemWithProps({ showHeader: false });
    expect(
      container.querySelector<HTMLElement>('[data-slot="gutter-time"]')!.title,
    ).toBe(full);
  });

  it("draws neither avatar nor author line on a follow-on row", () => {
    const { container } = renderItemWithProps({ showHeader: false });

    expect(authorLine(container)).toBeNull();
    expect(screen.queryByText("Alice Chen")).not.toBeInTheDocument();
    expect(screen.queryByText("AC")).not.toBeInTheDocument();
    expect(container.querySelector('[role="listitem"]')?.className).toContain(
      "[--row-pt:0.125rem]",
    );
  });

  it("keeps a follow-on's own time in the gutter, hidden until the row is revealed", () => {
    const { container, unmount } = renderItemWithProps({ showHeader: false });
    const gutter = container.querySelector<HTMLElement>(
      '[data-slot="gutter-time"]',
    );

    expect(gutter).not.toBeNull();
    expect(gutter?.getAttribute("dateTime")).toBe(message().created_at);
    // Hours and minutes: the run's author line already says AM or PM.
    expect(gutter?.textContent).toMatch(/^\d{1,2}:09$/);
    // Whole tokens: `group-hover/message:opacity-100` is always present.
    const hidden = gutter!.className.split(/\s+/);
    expect(hidden).toContain("opacity-0");
    expect(hidden).not.toContain("opacity-100");
    expect(hidden).toContain("group-hover/message:opacity-100");
    unmount();

    const revealed = renderItemWithProps({
      showHeader: false,
      isTapRevealed: true,
    });
    expect(
      revealed.container
        .querySelector('[data-slot="gutter-time"]')!
        .className.split(/\s+/),
    ).toContain("opacity-100");
  });

  it("anchors the gutter time to the right, so a long one spills left", () => {
    const { container } = renderItemWithProps({ showHeader: false });
    const tokens = container
      .querySelector('[data-slot="gutter-time"]')!
      .className.split(/\s+/);
    expect(tokens).toContain("flex");
    expect(tokens).toContain("justify-end");
  });

  it("keeps AM/PM in the gutter once the run has crossed noon", () => {
    const noon = new Date(2026, 7, 16, 12, 20).toISOString();
    const morning = new Date(2026, 7, 16, 11, 50).toISOString();
    const { container } = renderItemWithProps({
      message: message({ created_at: noon }),
      showHeader: false,
      runStartedAt: morning,
    });
    expect(
      container.querySelector('[data-slot="gutter-time"]')?.textContent,
    ).toBe(
      new Date(noon).toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      }),
    );
  });

  it("keeps the action bar on one line rather than wrapping it (#6637)", () => {
    const { container } = renderItem(message({ sender_id: VIEWER }));
    const bar = container.querySelector('[aria-label="Message actions"]')!;
    const tokens = bar.className.split(/\s+/);
    // One line that keeps its width: `fitActionBar` drops quick reactions
    // where it would not fit, instead of the bar wrapping onto a second row.
    expect(tokens).toContain("flex-nowrap");
    expect(tokens).toContain("shrink-0");
    expect(tokens).not.toContain("flex-wrap");
    expect(tokens).not.toContain("max-w-full");
  });

  it("sets the author name bold at the body size (#6642)", () => {
    const { container } = renderItem(message());
    const name = container.querySelector('[data-slot="author-line"]')
      ?.firstElementChild as HTMLElement;
    const tokens = name.className.split(/\s+/);
    expect(tokens).toContain("text-body");
    expect(tokens).toContain("font-bold");
    expect(tokens).not.toContain("text-label");
  });

  it("draws no gutter time on the row that starts a run", () => {
    const { container } = renderItem(message());
    expect(container.querySelector('[data-slot="gutter-time"]')).toBeNull();
    expect(container.querySelector('[role="listitem"]')?.className).toContain(
      "[--row-pt:1.25rem]",
    );
  });

  it("lifts the whole row one surface step when revealed", () => {
    const rest = renderItemWithProps();
    const row = rest.container.querySelector('[role="listitem"]')!;
    expect(row.className).toContain("hover:bg-surface-1");
    expect(row.className).not.toMatch(/(^|\s)bg-surface-1/);
    rest.unmount();

    const tapped = renderItemWithProps({ isTapRevealed: true });
    expect(
      tapped.container.querySelector('[role="listitem"]')?.className,
    ).toMatch(/(^|\s)bg-surface-1/);
  });

  it("keeps a deleted message's author line and draws the placeholder", () => {
    const { container } = renderItem(
      message({ sender_id: VIEWER, is_deleted: true }),
    );

    expect(screen.getByText("[message deleted]")).toBeInTheDocument();
    expect(authorLine(container)).not.toBeNull();
  });

  it("dims a pending message's text until it posts", () => {
    const { container } = renderItem(
      message({ sender_id: VIEWER, _status: "pending" }),
    );
    expect(bodyOf(container).className).toContain("text-muted-foreground");
    // The gray text is the whole pending state on screen: no caption and no
    // spinner under it (owner decision 2026-11-06). A screen reader hears it.
    expect(screen.queryByText("Sending…")).not.toBeInTheDocument();
    expect(screen.getByText("Sending")).toHaveClass("sr-only");
    expect(container.querySelector(".animate-spin")).toBeNull();
  });

  it("dims a failed message's text and says so in the danger tone", () => {
    const { container } = renderItem(
      message({ sender_id: VIEWER, _status: "failed", _error: "Offline" }),
    );
    expect(bodyOf(container).className).toContain("text-muted-foreground");
    expect(screen.getByText("Offline").parentElement?.className).toContain(
      "text-destructive-text",
    );
  });

  it("offers Retry and Discard on a failed row a resend can fix", () => {
    renderItemWithProps({
      message: message({
        sender_id: VIEWER,
        _status: "failed",
        _error: "Offline",
      }),
      onRetry: vi.fn(),
      onDiscard: vi.fn(),
    });
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Discard" })).toBeInTheDocument();
  });

  it("offers only Discard, with the reason, when the server refused it for good (#5448)", () => {
    const reason =
      "Polls are turned off for your chapter right now. An officer can turn them back on.";
    renderItemWithProps({
      message: message({
        sender_id: VIEWER,
        _status: "failed",
        _error: reason,
        _final: true,
      }),
      onRetry: vi.fn(),
      onDiscard: vi.fn(),
    });
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(screen.getByRole("button", { name: "Discard" })).toBeInTheDocument();
  });
});

/**
 * The action bar floats over the message's top edge, icon-only
 * (`components.md` §11 § Per-message actions; #2247's action-bar item).
 */
// A message that @-mentions the viewer wears the chapter accent, the way
// Discord marks a ping (components.md §11). The list is the server's resolved
// `mentions`, not a re-read of the body.
describe("MessageItem mentions the viewer", () => {
  it("tints the row with the accent-subtle fill and an accent bar", () => {
    renderItem(message({ content: "@You look", mentions: [OTHER, VIEWER] }));
    const row = screen.getByRole("listitem");
    expect(row).toHaveAttribute("data-mentions-viewer", "true");
    expect(row.className).toContain("bg-accent-subtle");
    expect(row.className).toContain("shadow-[inset_2px_0_0_var(--primary)]");
    // The tint is information, so a pointer deepens it rather than swapping
    // it for the neutral surface lift.
    expect(row.className).not.toContain("hover:bg-surface-1");
  });

  it("leaves the row plain when someone else is mentioned", () => {
    renderItem(message({ mentions: [OTHER] }));
    const row = screen.getByRole("listitem");
    expect(row).not.toHaveAttribute("data-mentions-viewer");
    expect(row.className).not.toContain("bg-accent-subtle");
  });

  it("leaves a deleted message plain", () => {
    renderItem(message({ is_deleted: true, mentions: [VIEWER] }));
    expect(screen.getByRole("listitem")).not.toHaveAttribute(
      "data-mentions-viewer",
    );
  });

  it("lights the viewer's own message when it reaches them, as their own @here does", () => {
    renderItem(
      message({
        sender_id: VIEWER,
        content: "@here build",
        mentions: [VIEWER],
      }),
    );
    expect(screen.getByRole("listitem")).toHaveAttribute(
      "data-mentions-viewer",
    );
  });

  it("leaves the viewer's own message plain when it reaches only others", () => {
    renderItem(message({ sender_id: VIEWER, mentions: [OTHER] }));
    expect(screen.getByRole("listitem")).not.toHaveAttribute(
      "data-mentions-viewer",
    );
  });

  it("trusts the server list, not an @ in the body", () => {
    renderItem(message({ content: "@Alice hi", mentions: [] }));
    expect(screen.getByRole("listitem")).not.toHaveAttribute(
      "data-mentions-viewer",
    );
  });
});

describe("MessageItem action bar", () => {
  function bar(container: HTMLElement): HTMLElement {
    const found = container.querySelector<HTMLElement>(
      '[role="group"][aria-label="Message actions"]',
    );
    if (!found) throw new Error("no action bar rendered");
    return found;
  }

  it("rides a sticky track over the message, sits above the row's top edge, and reserves no height", () => {
    for (const sender of [VIEWER, OTHER]) {
      const { container, unmount } = renderItem(message({ sender_id: sender }));
      const className = bar(container).className;
      const track = bar(container).parentElement!;
      const extent = container.querySelector<HTMLElement>(
        '[data-slot="message-extent"]',
      )!;

      // A zero-height sticky track in the message's own cell, so a tall
      // message keeps the bar on screen (2026-11-06).
      expect(track.dataset.slot, sender).toBe("action-track");
      expect(track.className.split(/\s+/), sender).toEqual(
        expect.arrayContaining([
          // A sticky box with no inset never sticks. The inset is the bar's
          // full height plus a margin, since the bar now sits wholly above
          // the row (#6637).
          "top-[calc(var(--row-pt)+2.25rem)]",
          "pointer-coarse:top-[calc(var(--row-pt)+3.25rem)]",
          "sticky",
          "h-0",
          // A zero-height flex row would stretch the bar to zero height.
          "items-start",
          "col-start-1",
          "row-start-1",
        ]),
      );
      expect(extent.parentElement, sender).toBe(track.parentElement);
      // The message is as wide as it draws.
      expect(extent.className.split(/\s+/), sender).toContain("w-fit");
      // Above the row's top edge, at its right (#6637): up its own height and
      // the row's top padding less 4px, so its foot just meets the row.
      expect(className, sender).toContain(
        "-translate-y-[calc(100%_+_max(var(--row-pt)_-_4px,_0px))]",
      );
      expect(className, sender).not.toContain(
        "-translate-y-[calc(50%+var(--row-pt))]",
      );
      expect(className.split(/\s+/), sender).toContain("ml-auto");
      // Opaque, because it overlaps the text it floats over.
      expect(className, sender).toContain("bg-card");
      unmount();
    }
  });

  it("drops quick reactions from the right until the bar fits its track, keeping one (#6637)", () => {
    const { container } = renderItem(message());
    const row = container.querySelector<HTMLElement>('[role="listitem"]')!;
    const barEl = bar(container);
    const track = barEl.parentElement!;
    const quick = Array.from(
      barEl.querySelectorAll<HTMLElement>("[data-quick-reaction]"),
    );
    expect(quick).toHaveLength(4);
    expect(quick.map((b) => b.getAttribute("aria-label"))).toEqual(
      quick.map(() => expect.stringMatching(/^React with /)),
    );
    const shownNames = () =>
      quick.filter((b) => !b.hidden).map((b) => b.getAttribute("aria-label"));
    const allNames = quick.map((b) => b.getAttribute("aria-label"));

    // jsdom lays nothing out, so the two widths `fitActionBar` reads are
    // stubbed: the track's, and the bar's, which shrinks by 32px for every
    // quick reaction hidden.
    Object.defineProperty(barEl, "offsetWidth", {
      configurable: true,
      get: () => 300 - 32 * quick.filter((b) => b.hidden).length,
    });
    const trackWidth = (value: number) =>
      Object.defineProperty(track, "clientWidth", {
        configurable: true,
        value,
      });

    // Room for all of it: every quick reaction stays.
    trackWidth(900);
    fireEvent.pointerEnter(row);
    expect(shownNames()).toEqual(allNames);

    // 40px short: the two rightmost go, the first two stay, in order.
    trackWidth(260);
    fireEvent.pointerEnter(row);
    expect(shownNames()).toEqual(allNames.slice(0, 2));
    expect(quick[2]!.hidden).toBe(true);
    expect(quick[3]!.hidden).toBe(true);

    // Far too narrow: still one left, never none.
    trackWidth(100);
    fireEvent.focusIn(row);
    expect(shownNames()).toEqual(allNames.slice(0, 1));

    // Widened again (a pane resized), the next reveal brings them all back.
    trackWidth(900);
    fireEvent.pointerEnter(row);
    expect(shownNames()).toEqual(allNames);
    // Nothing is placed by an inline margin any more.
    expect(barEl.style.marginLeft).toBe("");
  });

  it("moves the bar inside the row where the scroller would cut it off (#6637)", () => {
    const { container } = renderItem(message());
    const row = container.querySelector<HTMLElement>('[role="listitem"]')!;
    const barEl = bar(container);
    // The class that draws it inside the row, 4px under the content's top.
    expect(barEl.className).toContain("data-inside:translate-y-1");
    // jsdom lays nothing out: the scroller is the container, its top at 0.
    container.style.overflowY = "auto";
    container.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
    let barTop = -12;
    barEl.getBoundingClientRect = () => ({ top: barTop }) as DOMRect;

    // Above the scroller's top edge: it moves inside.
    fireEvent.pointerEnter(row);
    expect(barEl).toHaveAttribute("data-inside");

    // Room above the row again (scrolled down): back above it.
    barTop = 40;
    fireEvent.pointerEnter(row);
    expect(barEl).not.toHaveAttribute("data-inside");
  });

  it("fits the bar again when it comes back after an edit, with no new hover (#6637)", async () => {
    // jsdom lays nothing out. The bar is wider than its track by two quick
    // reactions until two are hidden; the remounted bar is a new element, so
    // the widths are stubbed on the prototype.
    const offset = vi
      .spyOn(HTMLElement.prototype, "offsetWidth", "get")
      .mockImplementation(function (this: HTMLElement) {
        if (this.getAttribute("aria-label") !== "Message actions") return 0;
        const hidden = this.querySelectorAll("[data-quick-reaction][hidden]");
        return 300 - 32 * hidden.length;
      });
    const client = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockImplementation(function (this: HTMLElement) {
        return this.dataset.slot === "action-track" ? 260 : 0;
      });
    try {
      const user = userEvent.setup();
      const { container } = renderItemWithProps({
        message: message({ sender_id: VIEWER }),
        onEdit: vi.fn(),
      });
      await chooseFromMore("Edit", user);
      expect(
        container.querySelector('[role="group"][aria-label="Message actions"]'),
      ).toBeNull();
      await user.click(screen.getByRole("button", { name: "Cancel" }));

      const quick = Array.from(
        bar(container).querySelectorAll<HTMLElement>("[data-quick-reaction]"),
      );
      expect(quick.map((b) => b.hidden)).toEqual([false, false, true, true]);
    } finally {
      offset.mockRestore();
      client.mockRestore();
    }
  });

  it("pads the row from the same value the bar centres on", () => {
    const lead = renderItem(message());
    expect(
      lead.container.querySelector('[role="listitem"]')?.className,
    ).toContain("[--row-pt:1.25rem]");
    // One source: the padding reads the variable, so the two cannot drift.
    expect(
      lead.container.querySelector('[role="listitem"]')?.className,
    ).toContain("pt-(--row-pt)");
    lead.unmount();

    const follow = renderItemWithProps({ showHeader: false });
    expect(
      follow.container.querySelector('[role="listitem"]')?.className,
    ).toContain("[--row-pt:0.125rem]");
  });

  it("takes the full width while editing", async () => {
    const user = userEvent.setup();
    const { container } = renderItemWithProps({
      message: message({ sender_id: VIEWER }),
      onEdit: vi.fn(),
    });
    await chooseFromMore("Edit", user);
    const extent = container.querySelector<HTMLElement>(
      '[data-slot="message-extent"]',
    )!;
    expect(extent.className.split(/\s+/)).toContain("w-full");
    expect(extent.className.split(/\s+/)).not.toContain("w-fit");
  });

  it("comes after the message in reading order", () => {
    const { container } = renderItem(message());
    const extent = container.querySelector('[data-slot="message-extent"]')!;

    // After the message in its cell, so a screen reader and the tab sequence
    // reach the message before the controls that act on it.
    expect(extent.nextElementSibling).toBe(bar(container).parentElement);
    expect(extent.parentElement?.lastElementChild).toBe(
      bar(container).parentElement,
    );
  });

  it("is revealed by keyboard focus, not by any focus a click leaves behind", () => {
    // `:focus-within` pinned the bar and the row's lift on screen after a
    // mouse click on a quick reaction, Save or an image preview, until
    // something else took focus (owner report 2026-11-06).
    const { container } = renderItemWithProps();
    const row = container.querySelector('[role="listitem"]')!;
    const rowTokens = row.className.split(/\s+/);
    const barTokens = bar(container).className.split(/\s+/);

    expect(rowTokens).toContain("has-[:focus-visible]:bg-surface-1");
    expect(barTokens).toContain(
      "group-has-[:focus-visible]/message:opacity-100",
    );
    const gutterTime = renderItemWithProps({
      showHeader: false,
    }).container.querySelector('[data-slot="gutter-time"]')!;
    const timeTokens = gutterTime.className.split(/\s+/);
    expect(timeTokens).toContain(
      "group-has-[:focus-visible]/message:opacity-100",
    );
    for (const token of [...rowTokens, ...barTokens, ...timeTokens]) {
      expect(token).not.toMatch(/focus-within/);
    }
    // A portalled menu takes focus and the pointer out of the row; its open
    // trigger holds the bar it hangs from.
    expect(barTokens).toContain("has-[[aria-expanded=true]]:opacity-100");
  });

  it("names every icon, and draws no word on any of them", () => {
    renderItemWithProps({
      message: message({ sender_id: VIEWER }),
      onReply: vi.fn(),
      onToggleBookmark: vi.fn(),
      onEdit: vi.fn(),
      onDelete: vi.fn(),
    });

    for (const name of ["Reply", "Open emoji picker", "More actions"]) {
      const button = screen.getByRole("button", { name });
      expect(button, name).toHaveAttribute("title");
      expect(button.textContent?.trim(), name).toBe("");
    }
  });

  it("holds only reactions, Reply, Start thread and More, and keeps the rest in More (#6637)", async () => {
    // A message where every one of the moved actions applies, plus Forward.
    const { container } = renderItemWithProps({
      message: message({ sender_id: VIEWER }),
      onReply: vi.fn(),
      onToggleBookmark: vi.fn(),
      onRemind: vi.fn(),
      onFlag: vi.fn(),
      onEdit: vi.fn(),
      onDelete: vi.fn(),
      onForward: vi.fn(),
    });
    const barEl = bar(container);
    const inBar = Array.from(barEl.querySelectorAll("button")).map(
      (button) => button.getAttribute("aria-label") ?? "",
    );
    for (const moved of [
      "Save",
      "Save message",
      "Remind me about this",
      "Flag",
      "Edit",
      "Delete",
    ]) {
      expect(inBar, moved).not.toContain(moved);
    }
    expect(inBar.filter((name) => !name.startsWith("React with "))).toEqual(
      expect.arrayContaining(["Open emoji picker", "Reply", "More actions"]),
    );

    // In the More menu instead, in the bar's old order, before Forward.
    expect(await moreItems()).toEqual([
      "Save message",
      "Remind me about this",
      "Flag",
      "Edit",
      "Delete",
      "Forward",
    ]);
  });
});

/**
 * #1193: `:hover` never fires on a coarse pointer, so the
 * per-message action cluster (quick reactions, Reply) was unreachable there.
 * `isTapRevealed`/`onToggleTapReveal` are the parent-owned reveal state; this
 * file pins the row's own half — the CSS class that actually paints it
 * visible, and the tap handler that requests the toggle.
 */
describe("MessageItem tap-to-reveal (#1193)", () => {
  function actionsCluster(container: HTMLElement): HTMLElement {
    const found = container.querySelector<HTMLElement>(
      '[role="group"][aria-label="Message actions"]',
    );
    if (!found) throw new Error("no action cluster rendered");
    return found;
  }

  it("hides the action cluster (no pointer events, no opacity) when not revealed", () => {
    const { container } = renderItemWithProps({ isTapRevealed: false });
    const cluster = actionsCluster(container);

    // Whole tokens, not substrings: the always-present `group-hover/message:`
    // variants contain these words too.
    const tokens = cluster.className.split(/\s+/);
    expect(tokens).toContain("pointer-events-none");
    expect(tokens).toContain("opacity-0");
    expect(tokens).not.toContain("opacity-100");
  });

  it("shows the action cluster when this row is the one tap-revealed", () => {
    const { container } = renderItemWithProps({ isTapRevealed: true });
    const cluster = actionsCluster(container);

    const tokens = cluster.className.split(/\s+/);
    expect(tokens).toContain("pointer-events-auto");
    expect(tokens).toContain("opacity-100");
    expect(tokens).not.toContain("opacity-0");
  });

  it("requests a toggle when the row is tapped", async () => {
    const user = userEvent.setup();
    const onToggleTapReveal = vi.fn();
    render(
      <div role="list">
        <MessageItem
          blockState={NOBODY_BLOCKED}
          message={message()}
          viewerId={VIEWER}
          showHeader
          nameFor={nameFor}
          onReact={vi.fn()}
          onUnreact={vi.fn()}
          isTapRevealed={false}
          onToggleTapReveal={onToggleTapReveal}
        />
      </div>,
    );

    await user.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("listitem"),
    });

    expect(onToggleTapReveal).toHaveBeenCalledTimes(1);
  });

  it("does not pin the cluster on a mouse click, which hover already covers", async () => {
    // A mouse click used to toggle the tap state, which held the bar and the
    // row's lift on screen until another row was clicked (2026-11-06).
    const user = userEvent.setup();
    const onToggleTapReveal = vi.fn();
    renderItemWithProps({ onToggleTapReveal });

    await user.click(screen.getByRole("listitem"));

    expect(onToggleTapReveal).not.toHaveBeenCalled();
  });

  it("does not toggle for a message with no actions to reveal (unconfirmed)", async () => {
    // `showActions` gates on `isConfirmed`; a pending row's tap must not
    // reach for a toggle that would reveal a cluster the row never renders.
    const user = userEvent.setup();
    const onToggleTapReveal = vi.fn();
    render(
      <div role="list">
        <MessageItem
          blockState={NOBODY_BLOCKED}
          message={message({ _status: "pending" })}
          viewerId={VIEWER}
          showHeader
          nameFor={nameFor}
          onReact={vi.fn()}
          onUnreact={vi.fn()}
          isTapRevealed={false}
          onToggleTapReveal={onToggleTapReveal}
        />
      </div>,
    );

    await user.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("listitem"),
    });

    expect(onToggleTapReveal).not.toHaveBeenCalled();
  });

  it("does not toggle when the tap ends a text selection inside this row", () => {
    // A click firing after the member lifted off from selecting text must
    // not also flip the action cluster open — that would be swallowing the
    // selection gesture with an unrelated UI change (acceptance criterion).
    const onToggleTapReveal = vi.fn();
    const { container } = renderItemWithProps({ onToggleTapReveal });

    const row = container.querySelector('[role="listitem"]');
    if (!row) throw new Error("no row rendered");
    // A real node inside the row, so `currentTarget.contains(anchorNode)`
    // is genuinely true — the scoped check this guards against a false
    // suppress from a *different* row's leftover selection (below).
    const anchorNode = row.querySelector("p, span") ?? row.firstElementChild;
    if (!anchorNode)
      throw new Error("row has no child to anchor a selection on");
    const getSelectionSpy = vi.spyOn(window, "getSelection").mockReturnValue({
      toString: () => "hello",
      anchorNode,
    } as unknown as Selection);

    row.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(onToggleTapReveal).not.toHaveBeenCalled();

    getSelectionSpy.mockRestore();
  });

  it("still toggles when a *different* row's selection is stale (iOS Safari lag)", () => {
    // The unscoped version of this guard (`window.getSelection()` checked
    // globally) would wrongly suppress this tap — the exact regression the
    // scoped `currentTarget.contains(anchorNode)` check exists to avoid.
    const onToggleTapReveal = vi.fn();
    const { container } = renderItemWithProps({ onToggleTapReveal });

    const elsewhere = document.createElement("div");
    document.body.appendChild(elsewhere);
    elsewhere.textContent = "leftover selection from another message";

    const row = container.querySelector('[role="listitem"]');
    if (!row) throw new Error("no row rendered");
    const getSelectionSpy = vi.spyOn(window, "getSelection").mockReturnValue({
      toString: () => "leftover selection from another message",
      anchorNode: elsewhere.firstChild,
    } as unknown as Selection);

    row.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(onToggleTapReveal).toHaveBeenCalledTimes(1);

    getSelectionSpy.mockRestore();
    elsewhere.remove();
  });

  it("does not toggle for a click on a button nested inside the row", async () => {
    // The reaction chips, Reply, and the emoji-picker trigger all live
    // inside this row; without this guard, using any of them would also
    // re-toggle the cluster in the same gesture (review finding).
    const user = userEvent.setup();
    const onToggleTapReveal = vi.fn();
    // Reply stages an inline reply now rather than opening the thread panel
    // (#489). The control is the same chip in the same cluster, so it is still
    // the right representative nested button for this guard — only the handler
    // it fires changed.
    const onReply = vi.fn();
    renderItemWithProps({ onToggleTapReveal, onReply, isTapRevealed: true });

    await user.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("button", { name: /reply/i }),
    });

    expect(onReply).toHaveBeenCalledTimes(1);
    expect(onToggleTapReveal).not.toHaveBeenCalled();
  });
});

/**
 * #489. `spec/behavior/chat/README.md` § Reply threads: "The UI shows the
 * replied-to message as a quote/preview above the reply… Discord-style
 * reply-with-quote, not Slack-style nested threads."
 *
 * Before this, the row's **Reply** control opened a thread panel, which had no
 * composer — so no web surface could author a reply at all — and nothing in the
 * timeline read `reply_to_id`.
 */
describe("MessageItem reply-with-quote (#489)", () => {
  const PARENT = message({ id: "parent-1", content: "the original" });

  it("stages an inline reply from the Reply control, and jumps nowhere", async () => {
    const user = userEvent.setup();
    const onReply = vi.fn();
    const onJumpToParent = vi.fn();
    renderItemWithProps({ onReply, onJumpToParent, isTapRevealed: true });

    await user.click(screen.getByRole("button", { name: /reply/i }));

    expect(onReply).toHaveBeenCalledTimes(1);
    // The whole defect: this control used to lead to a read-only panel.
    expect(onJumpToParent).not.toHaveBeenCalled();
  });

  it("offers no Reply control when the surface does not wire one", () => {
    // A chip that calls nothing is worse than no chip.
    renderItemWithProps({ isTapRevealed: true });
    expect(
      screen.queryByRole("button", { name: /reply/i }),
    ).not.toBeInTheDocument();
  });

  it("renders the parent's author and body above a reply", () => {
    renderItemWithProps({
      message: message({
        id: "child-1",
        reply_to_id: "parent-1",
        content: "agreed",
      }),
      replyParent: PARENT,
    });
    expect(screen.getByText("the original")).toBeInTheDocument();
    expect(screen.getByText("agreed")).toBeInTheDocument();
  });

  it("draws a name placeholder for the quoted author while the roster loads (#6127)", () => {
    renderItemWithProps({
      message: message({
        id: "child-1",
        reply_to_id: "parent-1",
        content: "agreed",
      }),
      replyParent: PARENT,
      nameFor: () => null,
      rosterLoading: true,
    });
    expect(screen.getByText("the original")).toBeInTheDocument();
    expect(screen.queryByText(/^Member /)).not.toBeInTheDocument();
    // The row's author line and the quote each draw one.
    expect(
      document.querySelectorAll('[data-slot="name-placeholder"]'),
    ).toHaveLength(2);
  });

  it("jumps to the quoted message from the quote (#2142)", async () => {
    // The quote used to open `ThreadPanel` in the Details rail. Both are gone;
    // the quote now scrolls the timeline to the message it quotes, which is the
    // same destination with a composer under it.
    const user = userEvent.setup();
    const onJumpToParent = vi.fn();
    renderItemWithProps({
      message: message({ id: "child-1", reply_to_id: "parent-1" }),
      replyParent: PARENT,
      onJumpToParent,
    });

    await user.click(screen.getByRole("button", { name: /the original/i }));

    expect(onJumpToParent).toHaveBeenCalledWith(PARENT);
  });

  it("renders no quote at all on a message that is not a reply", () => {
    renderItemWithProps({ message: message({ reply_to_id: null }) });
    expect(screen.queryByText(UNAVAILABLE_QUOTE)).not.toBeInTheDocument();
    expect(screen.queryByText("the original")).not.toBeInTheDocument();
  });

  it("still marks a reply as one when its parent is outside the loaded window", () => {
    // `undefined` (not a reply) and `null` (a reply whose parent is not loaded)
    // must stay distinguishable. Keyed on `reply_to_id`, not on `replyParent`,
    // so a missing parent cannot silently downgrade the row to a plain message.
    renderItemWithProps({
      message: message({ id: "child-1", reply_to_id: "gone" }),
      replyParent: null,
    });
    expect(screen.getByText(UNAVAILABLE_QUOTE)).toBeInTheDocument();
  });

  it("drops the quote on a deleted reply, as it drops the reactions", () => {
    // A tombstone is not something anyone said, so it must not keep asserting
    // what it was answering.
    renderItemWithProps({
      message: message({
        id: "child-1",
        reply_to_id: "parent-1",
        is_deleted: true,
      }),
      replyParent: PARENT,
    });
    expect(screen.queryByText("the original")).not.toBeInTheDocument();
  });

  it("quotes a deleted PARENT as a tombstone rather than hiding the quote", () => {
    // The opposite case, and it must not be folded into the one above: the
    // reply is still real and still needs to say what it answered.
    renderItemWithProps({
      message: message({ id: "child-1", reply_to_id: "parent-1" }),
      replyParent: message({ id: "parent-1", is_deleted: true, content: "" }),
    });
    expect(screen.getByText("[message deleted]")).toBeInTheDocument();
  });
});

/**
 * Edit is server-enforced own-only and, client-side, only offered for a
 * plain-text message (`canEditMessage`) — a card has no free-text `content`
 * a member typed. Delete is offered for the viewer's own message, or any
 * message when `canManageChannel` is set (mirrors the server's
 * `channels:manage` override).
 */
describe("MessageItem edited marker", () => {
  const edited = { edited_at: new Date(2026, 7, 16, 17, 12).toISOString() };

  it("marks an edited message after its text", () => {
    const { container } = renderItem(message(edited));
    const marker = screen.getByText("(edited)");
    // Inside the body, after the last line — not on the author line, which a
    // follow-on row does not draw.
    expect(
      container.querySelector('[data-slot="message-body"]'),
    ).toContainElement(marker);
    expect(
      container.querySelector('[data-slot="author-line"]'),
    ).not.toContainElement(marker);
  });

  it("marks an edited follow-on row, which has no author line (#2872)", () => {
    renderItemWithProps({ message: message(edited), showHeader: false });
    expect(screen.getByText("(edited)")).toBeInTheDocument();
  });

  it("marks the viewer's own edited message the same way", () => {
    renderItem(message({ ...edited, sender_id: VIEWER }));
    expect(screen.getByText("(edited)")).toBeInTheDocument();
  });

  it("marks a pinned message after its text, on a follow-on row too", () => {
    const { container } = renderItemWithProps({
      message: message({ is_pinned: true }),
      showHeader: false,
    });
    const pinned = screen.getByText("Pinned");
    expect(
      container.querySelector('[data-slot="message-body"]'),
    ).toContainElement(pinned);
    // A pinned message's pin is solid, as every on pin is (#4292).
    expect(pinned.querySelector("svg path")).toHaveAttribute(
      "fill-opacity",
      "1",
    );
    // A marker, not an action: the trailing captions' muted tone, never the
    // chapter accent (`foundations.md` §6).
    expect(pinned.closest("span")!.className).not.toContain("accent");
    expect(
      container.querySelector('[data-slot="message-trailing"]')!.className,
    ).toContain("text-muted-foreground");
  });

  it("marks a photo-only message on a line of its own under the photo", () => {
    const { container } = renderItem(
      message({
        ...edited,
        content: "",
        attachment_count: 1,
        is_pinned: true,
      }),
    );
    // No text row above the photo (§11): the markers follow the attachment.
    expect(container.querySelector('[data-slot="message-body"]')).toBeNull();
    const markers = container.querySelector('[data-slot="message-trailing"]')!;
    expect(markers).toHaveTextContent("(edited)Pinned");
    expect(
      screen.getByTestId("attachments").compareDocumentPosition(markers) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Flush with the column, not indented as if it trailed text.
    expect(markers.parentElement).toHaveClass("[&>span]:ml-0");
  });

  it("names an imported Discord author on the author line", () => {
    const { container } = renderItem(
      message({
        kind: "imported",
        sender_id: null,
        author_name: "archive-bot",
        author_external_id: "99",
      }),
    );
    expect(
      container.querySelector('[data-slot="author-line"]'),
    ).toHaveTextContent("archive-bot");
  });

  it("marks no pin on a deleted message", () => {
    renderItem(message({ is_pinned: true, is_deleted: true }));
    expect(screen.queryByText("Pinned")).not.toBeInTheDocument();
  });

  it("draws every card one width: the column, up to 28rem (#4136)", () => {
    // Filling, not hugging: a column of cards lines up, as the phone's do.
    renderItem(message({ kind: "announcement", content: "Formal is Friday" }));
    expect(
      screen.getByText("Formal is Friday").closest(".rounded-lg"),
    ).toHaveClass("w-[28rem]", "max-w-full");
    renderItem(message({ id: "dues-1", kind: "dues", content: "Pay up" }));
    expect(
      screen.getByText(/not built yet/).closest(".rounded-lg"),
    ).toHaveClass("w-[28rem]", "max-w-full");
  });

  it("marks an edited card under the card, not inside it", () => {
    const { container } = renderItem(
      message({
        ...edited,
        kind: "announcement",
        payload: { title: "Formal" },
      }),
    );
    const marker = screen.getByText("(edited)");
    expect(container.querySelector('[data-slot="message-body"]')).toBeNull();
    expect(marker).toBeInTheDocument();
  });

  it("drops the marker once the message is deleted, on either side", () => {
    const { unmount } = renderItem(message({ ...edited, is_deleted: true }));
    expect(screen.queryByText("(edited)")).not.toBeInTheDocument();
    unmount();
    renderItem(message({ ...edited, is_deleted: true, sender_id: VIEWER }));
    expect(screen.queryByText("(edited)")).not.toBeInTheDocument();
  });

  it("marks nothing on a message never edited", () => {
    renderItem(message());
    expect(screen.queryByText("(edited)")).not.toBeInTheDocument();
  });
});

describe("MessageItem edit and delete", () => {
  it("offers Edit on the viewer's own text message when onEdit is provided", async () => {
    renderItemWithProps({
      message: message({ sender_id: VIEWER }),
      onEdit: vi.fn(),
    });

    expect(await moreItems()).toContain("Edit");
  });

  it("does not offer Edit on someone else's message", async () => {
    renderItemWithProps({
      message: message({ sender_id: OTHER }),
      onEdit: vi.fn(),
      onDelete: vi.fn(),
      canManageChannel: true,
    });

    // More is there (Delete, under channels:manage), but holds no Edit.
    const items = await moreItems();
    expect(items).toContain("Delete");
    expect(items).not.toContain("Edit");
  });

  it("does not offer Edit on the viewer's own card message (no free-text content)", async () => {
    renderItemWithProps({
      message: message({ sender_id: VIEWER, kind: "announcement" }),
      onEdit: vi.fn(),
    });

    expect(await moreItems()).not.toContain("Edit");
  });

  it("does not offer Edit when no onEdit handler is given", async () => {
    renderItemWithProps({ message: message({ sender_id: VIEWER }) });

    expect(await moreItems()).not.toContain("Edit");
  });

  it("offers Delete on the viewer's own message when onDelete is provided", async () => {
    renderItemWithProps({
      message: message({ sender_id: VIEWER }),
      onDelete: vi.fn(),
    });

    expect(await moreItems()).toContain("Delete");
  });

  it("offers Delete on someone else's message only with channels:manage", async () => {
    const onDelete = vi.fn();
    const { rerender } = renderItemWithProps({
      message: message({ sender_id: OTHER }),
      onDelete,
      canManageChannel: false,
    });
    expect(await moreItems()).not.toContain("Delete");

    rerender(
      <div role="list">
        <MessageItem
          blockState={NOBODY_BLOCKED}
          message={message({ sender_id: OTHER })}
          viewerId={VIEWER}
          showHeader
          nameFor={nameFor}
          onReact={vi.fn()}
          onUnreact={vi.fn()}
          isTapRevealed={false}
          onToggleTapReveal={vi.fn()}
          onDelete={onDelete}
          canManageChannel
        />
      </div>,
    );
    expect(await moreItems()).toContain("Delete");
  });

  it("calls onDelete with the message id directly — MessageItem does not confirm on its own", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderItemWithProps({
      message: message({ id: "msg-9", sender_id: VIEWER }),
      onDelete,
    });

    await chooseFromMore("Delete", user);

    expect(onDelete).toHaveBeenCalledWith("msg-9");
  });

  it("opens an inline editor pre-filled with the current content, and saves on click", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn().mockResolvedValue(undefined);
    renderItemWithProps({
      message: message({ id: "msg-2", sender_id: VIEWER, content: "hello" }),
      onEdit,
    });

    await chooseFromMore("Edit", user);

    const textbox = screen.getByRole("textbox");
    expect(textbox).toHaveValue("hello");

    await user.clear(textbox);
    await user.type(textbox, "hello, edited");
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(onEdit).toHaveBeenCalledWith("msg-2", "hello, edited", []);
    // The editor closes once the save resolves.
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("hands the row's chip test to the editor, so its mentions open as chips (#2236)", async () => {
    const user = userEvent.setup();
    renderItemWithProps({
      message: message({ sender_id: VIEWER, content: "@Paul hi" }),
      onEdit: vi.fn(),
    });

    await chooseFromMore("Edit", user);

    expect(screen.getByRole("textbox")).toHaveAttribute("data-chips", "passed");
  });

  it("cancels without calling onEdit and restores the original content", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    renderItemWithProps({
      message: message({ sender_id: VIEWER, content: "hello" }),
      onEdit,
    });

    await chooseFromMore("Edit", user);
    await user.type(screen.getByRole("textbox"), " world");
    await user.click(screen.getByRole("button", { name: /cancel/i }));

    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText("hello")).toBeInTheDocument();
  });

  it("picks up a content change from elsewhere while the untouched editor is still open", async () => {
    // Same component instance across a content update (rows are keyed by
    // id, not remounted) — an edit landing from another of the viewer's own
    // sessions while this editor sits open-but-untouched must not leave it
    // showing what the message *used to* say.
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const { rerender } = renderItemWithProps({
      message: message({ id: "msg-1", sender_id: VIEWER, content: "hello" }),
      onEdit,
    });
    await chooseFromMore("Edit", user);
    expect(screen.getByRole("textbox")).toHaveValue("hello");

    rerender(
      <div role="list">
        <MessageItem
          blockState={NOBODY_BLOCKED}
          message={message({
            id: "msg-1",
            sender_id: VIEWER,
            content: "hello v2",
          })}
          viewerId={VIEWER}
          showHeader
          nameFor={nameFor}
          onReact={vi.fn()}
          onUnreact={vi.fn()}
          isTapRevealed={false}
          onToggleTapReveal={vi.fn()}
          onEdit={onEdit}
        />
      </div>,
    );

    expect(screen.getByRole("textbox")).toHaveValue("hello v2");
  });

  it("does not clobber an in-progress draft when content changes elsewhere after typing has started", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const { rerender } = renderItemWithProps({
      message: message({ id: "msg-1", sender_id: VIEWER, content: "hello" }),
      onEdit,
    });
    await chooseFromMore("Edit", user);
    await user.type(screen.getByRole("textbox"), " there");
    expect(screen.getByRole("textbox")).toHaveValue("hello there");

    rerender(
      <div role="list">
        <MessageItem
          blockState={NOBODY_BLOCKED}
          message={message({
            id: "msg-1",
            sender_id: VIEWER,
            content: "hello v2",
          })}
          viewerId={VIEWER}
          showHeader
          nameFor={nameFor}
          onReact={vi.fn()}
          onUnreact={vi.fn()}
          isTapRevealed={false}
          onToggleTapReveal={vi.fn()}
          onEdit={onEdit}
        />
      </div>,
    );

    expect(screen.getByRole("textbox")).toHaveValue("hello there");
  });

  it("closes the editor when Edit is withdrawn mid-edit, rather than leaving a Save that does nothing (#2775)", async () => {
    const user = userEvent.setup();
    const { rerender } = renderItemWithProps({
      message: message({ id: "msg-1", sender_id: VIEWER, content: "hello" }),
      onEdit: vi.fn(),
    });
    await chooseFromMore("Edit", user);
    expect(screen.getByRole("textbox")).toBeInTheDocument();

    // The channel was made read-only, or the member became an alumnus: the
    // shell stops passing `onEdit`.
    rerender(
      <div role="list">
        <MessageItem
          blockState={NOBODY_BLOCKED}
          message={message({
            id: "msg-1",
            sender_id: VIEWER,
            content: "hello",
          })}
          viewerId={VIEWER}
          showHeader
          nameFor={nameFor}
          onReact={vi.fn()}
          onUnreact={vi.fn()}
          isTapRevealed={false}
          onToggleTapReveal={vi.fn()}
        />
      </div>,
    );

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("keeps the editor open with the draft intact when the save rejects", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn().mockRejectedValue(new Error("network error"));
    renderItemWithProps({
      message: message({ sender_id: VIEWER, content: "hello" }),
      onEdit,
    });

    await chooseFromMore("Edit", user);
    await user.type(screen.getByRole("textbox"), " world");
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(onEdit).toHaveBeenCalledWith("msg-1", "hello world", []);
    expect(screen.getByRole("textbox")).toHaveValue("hello world");
  });

  it("hides reaction chips on a deleted message — nothing left to react to", () => {
    renderItemWithProps({
      message: message({
        sender_id: VIEWER,
        is_deleted: true,
        reactions: { "👍": [OTHER] },
      }),
    });

    expect(screen.queryByText("👍")).not.toBeInTheDocument();
  });

  it("draws imported Discord reaction totals as read-only chips", () => {
    const onReact = vi.fn();
    renderItemWithProps({
      onReact,
      message: message({
        kind: "imported",
        sender_id: null,
        author_name: "archive-bot",
        payload: {
          source: "discord",
          reactions: [
            { emoji: "🔥", name: null, count: 4 },
            { emoji: "party_blob", name: "party_blob", count: 2 },
          ],
        },
      }),
    });

    expect(
      screen.getByLabelText(/🔥 reaction, 4\. From the imported archive/),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(
        /:party_blob: reaction, 2\. From the imported archive/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /from the imported archive/i }),
    ).not.toBeInTheDocument();
    expect(onReact).not.toHaveBeenCalled();
  });

  it("does not draw payload.reactions on a live message", () => {
    renderItemWithProps({
      message: message({
        kind: "text",
        payload: {
          source: "discord",
          reactions: [{ emoji: "🔥", name: null, count: 4 }],
        },
      }),
    });
    expect(screen.queryByLabelText(/imported archive/)).not.toBeInTheDocument();
  });

  it("hides the imported summary on a deleted archive row", () => {
    renderItemWithProps({
      message: message({
        kind: "imported",
        is_deleted: true,
        sender_id: null,
        author_name: "archive-bot",
        payload: {
          source: "discord",
          reactions: [{ emoji: "🔥", name: null, count: 4 }],
        },
      }),
    });
    expect(screen.queryByLabelText(/imported archive/)).not.toBeInTheDocument();
  });

  it("closes an open editor rather than leaving a stale draft when the message is deleted out from under it", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const { rerender } = renderItemWithProps({
      message: message({ id: "msg-1", sender_id: VIEWER, content: "hello" }),
      onEdit,
    });
    await chooseFromMore("Edit", user);
    expect(screen.getByRole("textbox")).toBeInTheDocument();

    // A `channels:manage` holder (or the sender from another tab) deletes it
    // while this row's editor is still open.
    rerender(
      <div role="list">
        <MessageItem
          blockState={NOBODY_BLOCKED}
          message={message({
            id: "msg-1",
            sender_id: VIEWER,
            content: "hello",
            is_deleted: true,
          })}
          viewerId={VIEWER}
          showHeader
          nameFor={nameFor}
          onReact={vi.fn()}
          onUnreact={vi.fn()}
          isTapRevealed={false}
          onToggleTapReveal={vi.fn()}
          onEdit={onEdit}
        />
      </div>,
    );

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText("[message deleted]")).toBeInTheDocument();
  });
});

describe("MessageItem bookmark toggle (#462)", () => {
  it("renders no bookmark control when the surface does not wire one", async () => {
    // A control that silently does nothing is the dead end
    // spec/ui/design-system/README.md §5 rule 2 bans — the pins panel already
    // had to be rescued from exactly that. A
    // surface without `onToggleBookmark` hides the affordance instead.
    renderItemWithProps();

    expect(await moreItems()).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/Save/)]),
    );
    expect(
      screen.queryByRole("button", { name: /^Save$|^Saved$/ }),
    ).not.toBeInTheDocument();
  });

  it("offers Save message in More on an unbookmarked message, not on the bar (#6637)", async () => {
    renderItemWithProps({ onToggleBookmark: vi.fn(), isBookmarked: false });

    expect(
      screen.queryByRole("button", { name: /^Save$|^Saved$/ }),
    ).not.toBeInTheDocument();
    expect(await moreItems()).toEqual(["Save message"]);
  });

  it("names the item Remove from Saved once bookmarked", async () => {
    // A menu item, not a toggle button, so it says what choosing it does
    // rather than carrying `aria-pressed` under a fixed name (#6637; the
    // phone's long-press sheet uses the same two labels, `save-copy.ts`).
    renderItemWithProps({ onToggleBookmark: vi.fn(), isBookmarked: true });

    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    const item = await screen.findByRole("menuitem", {
      name: "Remove from Saved",
    });
    expect(item).not.toHaveAttribute("aria-pressed");
    expect(
      screen.queryByRole("menuitem", { name: "Save message" }),
    ).not.toBeInTheDocument();
    // The ribbon reads as on: solid, not the outline (#4292).
    expect(item.querySelector("svg path")).toHaveAttribute("fill-opacity", "1");
  });

  it("asks for the opposite of the current state, not a blind toggle", async () => {
    const onToggleBookmark = vi.fn();
    renderItemWithProps({ onToggleBookmark, isBookmarked: true });

    await chooseFromMore("Remove from Saved");

    expect(onToggleBookmark).toHaveBeenCalledWith("msg-1", false);
  });

  it("sends true when saving a message that is not yet bookmarked", async () => {
    const onToggleBookmark = vi.fn();
    renderItemWithProps({ onToggleBookmark, isBookmarked: false });

    await chooseFromMore("Save message");

    expect(onToggleBookmark).toHaveBeenCalledWith("msg-1", true);
  });

  it("shows no bookmark control on a deleted message", () => {
    // The whole action cluster is gated on `showActions`, which excludes
    // tombstones. The spec's deletion rule is that an *existing* bookmark
    // survives — not that a tombstone can be bookmarked fresh — and the
    // Bookmarks panel is where that survival is asserted.
    renderItemWithProps({
      message: message({ is_deleted: true, content: "[message deleted]" }),
      onToggleBookmark: vi.fn(),
    });

    // No bar, so no More to find Save message in either.
    expect(
      screen.queryByRole("button", { name: "More actions" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Save$|^Saved$/ }),
    ).not.toBeInTheDocument();
  });
});

/**
 * "Remind me about this" (#4957): Slack's presets and Custom…, a submenu of
 * More after Save (#6637). The submenu itself is
 * `message-reminder-menu.spec.tsx`'s; the row owes the item, gated on its
 * callback, the message id with the pick, and the Custom… dialog it holds.
 */
describe("MessageItem reminder (#4957)", () => {
  it("offers no reminder control on a surface that doesn't wire one", async () => {
    renderItemWithProps();
    expect(await moreItems()).not.toContain("Remind me about this");
    expect(
      screen.queryByRole("button", { name: "Remind me about this" }),
    ).not.toBeInTheDocument();
  });

  it("hands the picked time on with the message id", async () => {
    const onRemind = vi.fn();
    renderItemWithProps({ onRemind });

    await chooseFromMore("Remind me about this");
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "In 1 hour" }),
    );

    expect(onRemind).toHaveBeenCalledWith("msg-1", expect.any(Date));
  });

  it("opens Custom… as a dialog that outlives the menu it was chosen from", async () => {
    const onRemind = vi.fn();
    renderItemWithProps({ onRemind });

    await chooseFromMore("Remind me about this");
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Custom…" }),
    );

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
    expect(onRemind).not.toHaveBeenCalled();
  });

  it("hands a Custom… time on with the message id", async () => {
    const onRemind = vi.fn();
    renderItemWithProps({ onRemind });

    await chooseFromMore("Remind me about this");
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Custom…" }),
    );
    const time = await screen.findByLabelText("Time");
    await userEvent.clear(time);
    await userEvent.type(time, "5:30pm");
    await userEvent.click(screen.getByRole("button", { name: "Set reminder" }));

    expect(onRemind).toHaveBeenCalledTimes(1);
    const [id, at] = onRemind.mock.calls[0]! as [string, Date];
    expect(id).toBe("msg-1");
    expect(at.getHours()).toBe(17);
    expect(at.getMinutes()).toBe(30);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

/**
 * #1733 — the `unconfirmed` row: a heavy command whose response was lost.
 *
 * The row must read as "we don't know", not as a failure, and its only action
 * must be a replay of the original request. Both halves are load-bearing: red
 * "failed" styling is what makes an officer re-type the command, and a Discard
 * here would throw away the only trace of a grant that may have committed.
 */
const REPLAY = {
  command: "points",
  channelId: "chan-1",
  clientMessageId: "client-1",
  body: {
    target_user_id: OTHER,
    amount: 5,
    category: "MANUAL",
    reason: "great work",
    channel_id: "chan-1",
    client_message_id: "client-1",
  },
} as const;

function unconfirmedMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return message({
    sender_id: VIEWER,
    kind: "loading",
    content: "Granting 5 points…",
    _status: "unconfirmed",
    _error: "Not confirmed — these points may or may not have been recorded.",
    _replay: REPLAY,
    ...overrides,
  } as Partial<ChatMessage>);
}

describe("MessageItem unconfirmed rows (#1733)", () => {
  it("offers Retry", () => {
    renderItemWithProps({
      message: unconfirmedMessage(),
      onRetryUnconfirmed: vi.fn(),
    });

    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  // The row may be the only trace of a committed ledger write.
  it("offers no Discard, even when a discard handler is wired", () => {
    renderItemWithProps({
      message: unconfirmedMessage(),
      onRetryUnconfirmed: vi.fn(),
      onDiscard: vi.fn(),
    });

    expect(
      screen.queryByRole("button", { name: /discard/i }),
    ).not.toBeInTheDocument();
  });

  it("replays the original request, not just the cache key", async () => {
    const onRetryUnconfirmed = vi.fn();
    renderItemWithProps({
      message: unconfirmedMessage(),
      onRetryUnconfirmed,
    });

    await userEvent.click(screen.getByRole("button", { name: /retry/i }));

    // The ORIGINAL body, carrying the ORIGINAL client_message_id — that is what
    // lets the server recognise the replay instead of writing a second row.
    expect(onRetryUnconfirmed).toHaveBeenCalledWith(REPLAY);
  });

  it("shows the unconfirmed note rather than a send-failure message", () => {
    renderItemWithProps({
      message: unconfirmedMessage(),
      onRetryUnconfirmed: vi.fn(),
    });

    expect(
      screen.getByText(/may or may not have been recorded/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/send failed/i)).not.toBeInTheDocument();
  });

  // A row with no replay descriptor has nothing safe to resend, so it must not
  // render a control that would do nothing.
  it("renders no retry control when the row carries no replay", () => {
    renderItemWithProps({
      message: unconfirmedMessage({ _replay: undefined }),
      onRetryUnconfirmed: vi.fn(),
    });

    expect(
      screen.queryByRole("button", { name: /retry/i }),
    ).not.toBeInTheDocument();
  });

  it("disables the control while a replay is in flight, so one click is one replay", async () => {
    let release: () => void = () => {};
    const onRetryUnconfirmed = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    renderItemWithProps({
      message: unconfirmedMessage(),
      onRetryUnconfirmed,
    });

    const button = screen.getByRole("button", { name: /retry/i });
    await userEvent.click(button);

    expect(screen.getByRole("button", { name: /retrying/i })).toBeDisabled();
    expect(onRetryUnconfirmed).toHaveBeenCalledTimes(1);
    release();
  });
});

/**
 * Regression guards from the #1733 review: an unconfirmed row must not look
 * like one still in flight, and its note must actually be announced.
 */
describe("MessageItem unconfirmed presentation (#1733 review)", () => {
  it("does not render the row as busy", () => {
    const { container } = renderItemWithProps({
      message: unconfirmedMessage(),
      onRetryUnconfirmed: vi.fn(),
    });

    // A shimmer under aria-busy reads as "still working", so an officer waits
    // instead of pressing Retry — and a possibly-committed grant gets re-typed.
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it("announces the unconfirmed note in a live region", () => {
    renderItemWithProps({
      message: unconfirmedMessage(),
      onRetryUnconfirmed: vi.fn(),
    });

    const note = screen.getByText(/may or may not have been recorded/i);
    expect(note.closest("[aria-live]")).not.toBeNull();
  });

  it("keeps a genuinely pending row busy", () => {
    const { container } = renderItemWithProps({
      message: unconfirmedMessage({
        _status: "pending",
        _error: undefined,
        _replay: undefined,
      } as Partial<ChatMessage>),
    });

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it("swallows a rejected retry rather than leaving it unhandled", async () => {
    const onRetryUnconfirmed = vi.fn(() => Promise.reject(new Error("boom")));
    renderItemWithProps({
      message: unconfirmedMessage(),
      onRetryUnconfirmed,
    });

    await userEvent.click(screen.getByRole("button", { name: /retry/i }));

    // The button must return to a usable state; the handler owns reporting.
    expect(
      await screen.findByRole("button", { name: /^retry$/i }),
    ).toBeEnabled();
  });
});

describe("MessageItem unconfirmed live regions (#1733 review)", () => {
  // Two populated live regions on one row get re-announced together on every
  // Virtuoso remount. A terminal row is not a live status.
  it("leaves exactly one live region on the row", () => {
    const { container } = renderItemWithProps({
      message: unconfirmedMessage(),
      onRetryUnconfirmed: vi.fn(),
    });

    const populated = Array.from(
      container.querySelectorAll("[aria-live]"),
    ).filter((el) => (el.textContent ?? "").trim().length > 0);
    expect(populated).toHaveLength(1);
  });

  it("keeps the card a live status while it is genuinely pending", () => {
    const { container } = renderItemWithProps({
      message: unconfirmedMessage({
        _status: "pending",
        _error: undefined,
        _replay: undefined,
      } as Partial<ChatMessage>),
    });

    expect(container.querySelector('[role="status"]')).not.toBeNull();
  });

  // The row's note must not restate the toast's guidance: it sits directly
  // above its own Retry button, where "use Retry on the message" is nonsense.
  it("does not print the toast's guidance on the row", () => {
    renderItemWithProps({
      message: unconfirmedMessage(),
      onRetryUnconfirmed: vi.fn(),
    });

    expect(screen.queryByText(/use retry on the message/i)).toBeNull();
  });
});

/**
 * #1789 — `card_posted: false`: the write committed, the chat card did not.
 *
 * Distinct from `unconfirmed` on purpose. Retry is the dangerous action here
 * (a fresh command mints a new key and doubles an append-only write), so the
 * row must not offer one. The sticky warning toast is secondary and evictable
 * (`TOAST_LIMIT = 1`); this row is the trace that has to survive that.
 */
function recordedMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return message({
    sender_id: VIEWER,
    kind: "loading",
    content: "Granting 5 points…",
    _status: "recorded",
    _error:
      "Points recorded — the chat card didn't post. Don't run this command again.",
    ...overrides,
  } as Partial<ChatMessage>);
}

describe("MessageItem recorded rows (#1789)", () => {
  it("offers neither Retry nor Discard, even when those handlers are wired", () => {
    renderItemWithProps({
      message: recordedMessage(),
      onRetry: vi.fn(),
      onDiscard: vi.fn(),
      onRetryUnconfirmed: vi.fn(),
    });

    expect(
      screen.queryByRole("button", { name: /retry/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /discard/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/granting 5 points/i)).toBeInTheDocument();
  });

  it("does not render the row as busy", () => {
    const { container } = renderItemWithProps({
      message: recordedMessage(),
    });

    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it("announces the recorded note in a live region, not as a failure", () => {
    const { container } = renderItemWithProps({
      message: recordedMessage(),
    });

    const note = screen.getByText(/don't run this command again/i);
    expect(note.closest("[aria-live]")).not.toBeNull();
    expect(note.className).not.toMatch(/destructive/);
    expect(container.querySelector(".text-destructive-text")).toBeNull();
  });

  it("keeps the recorded row after the next toast evicts the warning", () => {
    renderItemWithProps({
      message: recordedMessage(),
      onRetry: vi.fn(),
      onDiscard: vi.fn(),
    });

    expect(
      screen.getByText(/don't run this command again/i),
    ).toBeInTheDocument();

    // MessageItem does not subscribe to toast state — that independence is
    // the architecture (#1789). This half pins the eviction path itself:
    // `ADD_TOAST` slices to `TOAST_LIMIT = 1`. Raising that limit is not
    // this issue's fix.
    const after = reducer(
      {
        toasts: [
          {
            id: "warning",
            title: "/points partly succeeded",
            description:
              "Points were recorded, but the chat card couldn't be posted.",
            open: true,
          },
        ],
      },
      {
        type: "ADD_TOAST",
        toast: {
          id: "next",
          title: "Messages can't carry attachments",
          open: true,
        },
      },
    );
    expect(after.toasts).toHaveLength(1);
    expect(after.toasts[0]?.id).toBe("next");
    expect(after.toasts.some((t) => t.id === "warning")).toBe(false);

    expect(
      screen.getByText(/don't run this command again/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /retry/i }),
    ).not.toBeInTheDocument();
  });
});

/**
 * The inline editor takes the body's place, at the body column's width.
 *
 * Under the §11 bubble layout this suite pinned a fix for a "postage stamp"
 * editor: a `<textarea>` inside a shrink-wrapped bubble resolved its `w-full`
 * circularly and sized itself from `cols=20`. The compact layout's body column
 * is a `flex-1` track with a definite width, so that cannot recur; what is
 * left to pin is that the editor stays in the row and fills that column.
 * jsdom computes no layout, so these assert the structure, not pixels.
 */
describe("MessageItem inline editor", () => {
  /** The edit surface itself — the element the textarea is wrapped in. */
  function editSurface(): HTMLElement {
    const field = screen.getByRole("textbox");
    if (!field.parentElement) throw new Error("editor is not mounted");
    return field.parentElement;
  }

  async function openEditor(content = "hello") {
    const user = userEvent.setup();
    const rendered = renderItemWithProps({
      message: message({ sender_id: VIEWER, content }),
      onEdit: vi.fn().mockResolvedValue(undefined),
    });
    await chooseFromMore("Edit", user);
    return { user, ...rendered };
  }

  it("edits in the row itself, never in a dialog or a popover", async () => {
    const { container } = await openEditor();

    // A dialog or popover portals out of the row, so the row would no longer
    // contain the field. Queried through `screen`, not `container`: Radix
    // portals a Dialog or a Popover to `document.body`, a *sibling* of the
    // container RTL renders into, so a container-scoped query for one is null
    // whether or not it is there — a tripwire that cannot trip.
    const row = container.querySelector('[role="listitem"]');
    expect(row).not.toBeNull();
    expect(row).toContainElement(screen.getByRole("textbox"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("takes the body's place in the body column, at its full width", async () => {
    const { container } = await openEditor();

    expect(container.querySelector('[data-slot="message-body"]')).toBeNull();
    expect(editSurface().className).toContain("w-full");
    // The column the field fills is the flex-1 track beside the gutter, which
    // is what gives `w-full` a definite width to resolve against.
    expect(editSurface().parentElement?.className).toContain("flex-1");
  });

  it("is the plain text input, not a bubble in draft", async () => {
    await openEditor();

    expect(editSurface().className).not.toContain("rounded-[18px]");
    // The field's own type and growth are the editor's:
    // `inline-message-editor.spec.tsx`.
  });

  it("gives the body back when the editor closes", async () => {
    const { container, user } = await openEditor();

    await user.click(screen.getByRole("button", { name: /cancel/i }));

    expect(
      container.querySelector('[data-slot="message-body"]'),
    ).not.toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("keeps the reply quote in place while editing", async () => {
    const user = userEvent.setup();
    renderItemWithProps({
      message: message({ sender_id: VIEWER, reply_to_id: "msg-parent" }),
      replyParent: message({ id: "msg-parent", content: "the original" }),
      onEdit: vi.fn(),
    });
    expect(screen.getByText("the original")).toBeInTheDocument();

    await chooseFromMore("Edit", user);

    // Only the *body* becomes editable. A quote is a property of the message,
    // not of how its text is drawn, and it is not what is being edited —
    // dropping it was the other half of the jump, since the block also lost
    // whatever width the quote was contributing. The attachment list rides the
    // same rung of the block and is covered by the same change, but it cannot
    // be mounted here: `MessageAttachments` resolves signed URLs through
    // `useFrappClient` and needs a provider this suite does not stand up.
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(screen.getByText("the original")).toBeInTheDocument();
  });

  it("gives the field a name of its own", async () => {
    await openEditor();

    // The row has no visible label to point at, so without this the one control
    // a member is asked to type into announces as an unnamed text field.
    expect(
      screen.getByRole("textbox", { name: /edit message/i }),
    ).toBeInTheDocument();
  });
});

/**
 * Keyboard and focus for the inline editor. Escape and Enter already worked and
 * were untested; the focus hand-back did not exist — Cancel dropped focus to
 * `<body>`, which on a virtualized timeline means the next Tab starts over at
 * the top of the document rather than at the message the member was just
 * editing.
 */
describe("MessageItem inline editor keyboard", () => {
  async function openEditor(content = "hello") {
    const user = userEvent.setup();
    const onEdit = vi.fn().mockResolvedValue(undefined);
    const rendered = renderItemWithProps({
      message: message({ id: "msg-kb", sender_id: VIEWER, content }),
      onEdit,
    });
    await chooseFromMore("Edit", user);
    return { user, onEdit, ...rendered };
  }

  it("closes on Escape without saving", async () => {
    const { user, onEdit } = await openEditor();

    await user.type(screen.getByRole("textbox"), " world");
    await user.keyboard("{Escape}");

    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText("hello")).toBeInTheDocument();
  });

  it("returns focus to More, which holds Edit, when the editor is dismissed from the keyboard", async () => {
    const { user } = await openEditor();

    await user.keyboard("{Escape}");

    // The cluster is unmounted for the whole time the editor is open, so the
    // button being focused here did not exist at the moment Escape fired — the
    // hand-back has to survive that commit and land after the remount. Edit
    // is a More menu item now (#6637), so the hand-back lands on More.
    expect(screen.getByRole("button", { name: "More actions" })).toHaveFocus();
  });

  it("returns focus to More, which holds Edit, after a keyboard save too", async () => {
    const { user, onEdit } = await openEditor();

    await user.keyboard("{Enter}");

    // Saving is the *common* way out of the editor, so skipping the hand-back
    // here left the usual path with the defect the rare one was fixed for:
    // `disabled` drops focus to the body while the request is in flight, and
    // the next Tab then restarts at the top of a 200-row timeline.
    expect(onEdit).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "More actions" })).toHaveFocus();
  });

  it("does not pin the hover cluster open when the mouse dismissed the editor", async () => {
    const { user } = await openEditor();

    await user.click(screen.getByRole("button", { name: /cancel/i }));

    // The action cluster is revealed by a `:focus-visible` in the row, and a
    // script focus right after a keyboard event can match it, so focusing More
    // (Edit's trigger, #6637) can hold it open. That is what a keyboard user wants and the opposite of
    // what a member who just clicked Cancel wants — their pointer is somewhere
    // else, and they would be left with four controls painted over the message
    // until focus happened to move again. A real click reports `detail >= 1`;
    // keyboard activation of a button reports 0.
    expect(
      screen.getByRole("button", { name: "More actions" }),
    ).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it("hands the caret back to the field when a save fails", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn().mockRejectedValue(new Error("network error"));
    renderItemWithProps({
      message: message({ sender_id: VIEWER, content: "hello" }),
      onEdit,
    });
    await chooseFromMore("Edit", user);
    await user.type(screen.getByRole("textbox"), " world");
    await user.click(screen.getByRole("button", { name: /save/i }));

    // The editor stays open with the draft — already covered above — but
    // `disabled` blurred the field for the duration of the request, so being
    // told to try again used to mean clicking back into the form first.
    expect(screen.getByRole("textbox")).toHaveValue("hello world");
    expect(screen.getByRole("textbox")).toHaveFocus();
  });

  it("refuses to save a draft emptied down to whitespace", async () => {
    const { user, onEdit } = await openEditor();

    await user.clear(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "   ");

    // Deleting a message is a different control with a different authorization
    // (`channels:manage` overrides ownership there and not here), so emptying
    // the field must not become a back door to it. Enter is gated by the same
    // `saveEdit` guard as the button, not only by the button's `disabled`.
    expect(screen.getByRole("button", { name: /save/i })).toBeDisabled();
    await user.keyboard("{Enter}");
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("saves on Enter and keeps Shift+Enter for a newline", async () => {
    const { user, onEdit } = await openEditor();

    await user.type(
      screen.getByRole("textbox"),
      " one{Shift>}{Enter}{/Shift}two",
    );
    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toHaveValue("hello one\ntwo");

    await user.keyboard("{Enter}");

    expect(onEdit).toHaveBeenCalledWith("msg-kb", "hello one\ntwo", []);
  });

  it("saves the members picked in the edit beside the text (#3835)", async () => {
    const { user, onEdit } = await openEditor();
    await user.type(screen.getByRole("textbox"), " @Jane Doe");
    await user.keyboard("{Enter}");
    expect(onEdit).toHaveBeenCalledWith("msg-kb", "hello @Jane Doe", [
      { user_id: "u-jane", label: "Jane Doe" },
    ]);
  });
});

/**
 * Whose reaction a chip is (#2243).
 *
 * `mine` used to be `viewerId ? group.userIds.includes(viewerId) : false`, which
 * on an unresolved viewer is the same confident `false` that mis-drew the bubble
 * — but with a worse consequence than a side. A chip that reads unlit does not
 * merely look wrong: its click handler sends `onReact`, so tapping the reaction
 * you already left adds a second one instead of removing yours. `viewerId` is
 * non-nullable now and the ternary is gone; these pin the behaviour it was
 * guarding, which nothing asserted before.
 *
 * Targeted by the `N, including you` label rather than the emoji text, because
 * `ReactionQuickPick` renders the same glyph in the hover row under a different
 * label (`React with 👍`).
 */
describe("MessageItem reaction chip ownership (#2243)", () => {
  it("lights the viewer's own reaction and removes it on click", async () => {
    const onReact = vi.fn();
    const onUnreact = vi.fn();
    renderItemWithProps({
      message: message({ reactions: { [reactionActionType("👍")]: [VIEWER] } }),
      onReact,
      onUnreact,
    });

    const chip = screen.getByRole("button", { name: /including you/i });
    expect(chip).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(chip);

    expect(onUnreact).toHaveBeenCalledWith("msg-1", "👍");
    expect(onReact).not.toHaveBeenCalled();
  });

  it("leaves someone else's reaction unlit and adds to it on click", async () => {
    const onReact = vi.fn();
    const onUnreact = vi.fn();
    renderItemWithProps({
      message: message({ reactions: { [reactionActionType("👍")]: [OTHER] } }),
      onReact,
      onUnreact,
    });

    const chip = screen.getByRole("button", {
      name: /reaction, 1\. Click to react/i,
    });
    expect(chip).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(chip);

    expect(onReact).toHaveBeenCalledWith("msg-1", "👍");
    expect(onUnreact).not.toHaveBeenCalled();
  });
});

// #3909: the audit log's record can't be altered or erased. Frapp's entries
// offer no Delete, and nothing there offers a new flag; a flag already on a
// line can still come off, and a member's post from before it was read-only
// keeps its Delete.
describe("MessageItem in the audit log (#3909)", () => {
  const entry = () =>
    message({
      sender_id: SYSTEM_SENDER_ID,
      kind: "system_audit",
      content: "Role updated",
    });

  it("offers no Delete on Frapp's entries, even with channels:manage", async () => {
    renderItemWithProps({
      message: entry(),
      onDelete: vi.fn(),
      canManageChannel: true,
      inAuditLog: true,
    });
    expect(await moreItems()).not.toContain("Delete");
  });

  it("keeps Delete on a member's own post there", async () => {
    renderItemWithProps({
      message: message({ sender_id: VIEWER }),
      onDelete: vi.fn(),
      inAuditLog: true,
    });
    expect(await moreItems()).toContain("Delete");
  });

  it("offers no Flag on a line with no flag", async () => {
    renderItemWithProps({
      message: message({ sender_id: VIEWER }),
      onFlag: vi.fn(),
      inAuditLog: true,
    });
    expect(await moreItems()).not.toContain("Flag");
  });

  it("offers only Remove flag on a flagged line", async () => {
    const onFlag = vi.fn();
    renderItemWithProps({
      message: { ...entry(), flag: "important", flagged_by: OTHER },
      onFlag,
      canManageChannel: true,
      inAuditLog: true,
    });
    await chooseFromMore("Flag");
    await screen.findByRole("menuitem", { name: "Remove flag" });
    // The submenu's items, past the More menu's own Flag trigger.
    expect(
      screen
        .getAllByRole("menuitem")
        .map((item) => item.textContent)
        .filter((text) => text !== "Flag"),
    ).toEqual(["Remove flag"]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Remove flag" }),
    );
    expect(onFlag).toHaveBeenCalledWith("msg-1", null);
  });
});

describe("MessageItem Forward (#4907)", () => {
  it("offers Forward first behind More, on the viewer's own message too", async () => {
    const onForward = vi.fn();
    renderItemWithProps({
      message: message({ sender_id: VIEWER }),
      onForward,
    });
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getAllByRole("menuitem")[0]).toHaveTextContent("Forward");
    await userEvent.click(screen.getByRole("menuitem", { name: "Forward" }));
    expect(onForward).toHaveBeenCalledWith(
      expect.objectContaining({ id: "msg-1" }),
    );
  });

  it("puts Forward above Report and Block", async () => {
    renderItemWithProps({
      onForward: vi.fn(),
      onReport: vi.fn(),
      onBlock: vi.fn(),
      isMember: () => true,
    });
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Forward", "Report message", "Block Alice Chen"]);
  });

  it("isn't offered without a handler, so the viewer's own row keeps no More", () => {
    renderItemWithProps({ message: message({ sender_id: VIEWER }) });
    expect(
      screen.queryByRole("button", { name: "More actions" }),
    ).not.toBeInTheDocument();
  });
});

describe("MessageItem Time out (#6006)", () => {
  it("puts Time out after Report and before Block, and hands over the message", async () => {
    const onTimeOut = vi.fn();
    renderItemWithProps({
      onReport: vi.fn(),
      onBlock: vi.fn(),
      onTimeOut,
      isMember: () => true,
    });
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Report message", "Time out", "Block Alice Chen"]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Time out" }));
    expect(onTimeOut).toHaveBeenCalledWith(
      expect.objectContaining({ id: "msg-1" }),
    );
  });

  it("never on the viewer's own message", () => {
    renderItemWithProps({
      message: message({ sender_id: VIEWER }),
      onTimeOut: vi.fn(),
    });
    expect(
      screen.queryByRole("button", { name: "More actions" }),
    ).not.toBeInTheDocument();
  });
});

describe("MessageItem Report and Block (#2687)", () => {
  const everyoneIsMember = () => true;

  /** The open More menu's rows, a separator drawn as "|" (#6637). */
  async function moreRows(): Promise<string[]> {
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    const menu = await screen.findByRole("menu");
    return Array.from(
      menu.querySelectorAll('[role="menuitem"], [role="separator"]'),
    ).map((row) =>
      row.getAttribute("role") === "separator" ? "|" : (row.textContent ?? ""),
    );
  }

  it("divides More into the message's own actions, sharing, and moderation (#6637)", async () => {
    renderItemWithProps({
      onToggleBookmark: vi.fn(),
      onForward: vi.fn(),
      onReport: vi.fn(),
      onBlock: vi.fn(),
      isMember: everyoneIsMember,
    });
    expect(await moreRows()).toEqual([
      "Save message",
      "|",
      "Forward",
      "|",
      "Report message",
      "Block Alice Chen",
    ]);
  });

  it("keeps one divider between the message's own actions and moderation when nothing is shared (#6637)", async () => {
    renderItemWithProps({
      onToggleBookmark: vi.fn(),
      onReport: vi.fn(),
      onBlock: vi.fn(),
      isMember: everyoneIsMember,
    });
    expect(await moreRows()).toEqual([
      "Save message",
      "|",
      "Report message",
      "Block Alice Chen",
    ]);
  });

  it("offers Report and Block on someone else's message, behind More", async () => {
    const onReport = vi.fn();
    const onBlock = vi.fn();
    renderItemWithProps({ onReport, onBlock, isMember: everyoneIsMember });
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Report message" }),
    );
    expect(onReport).toHaveBeenCalledWith(
      expect.objectContaining({ id: "msg-1" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Block Alice Chen" }),
    );
    expect(onBlock).toHaveBeenCalledWith(
      expect.objectContaining({ id: "msg-1" }),
    );
  });

  it("does not pin the bar open when a menu item is chosen", async () => {
    const onToggleTapReveal = vi.fn();
    const onReport = vi.fn();
    renderItemWithProps({
      onReport,
      onBlock: vi.fn(),
      isMember: everyoneIsMember,
      onToggleTapReveal,
    });
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    // A touch pick: a mouse click never toggles the tap state at all, so it
    // would pass without reaching the menuitem guard this pins.
    await userEvent.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("menuitem", { name: "Report message" }),
    });
    expect(onReport).toHaveBeenCalledTimes(1);
    expect(onToggleTapReveal).not.toHaveBeenCalled();
  });

  it("offers neither on the viewer's own message", () => {
    renderItemWithProps({
      message: message({ sender_id: VIEWER }),
      onReport: vi.fn(),
      onBlock: vi.fn(),
      isMember: everyoneIsMember,
    });
    expect(
      screen.queryByRole("button", { name: "More actions" }),
    ).not.toBeInTheDocument();
  });

  it("keeps Report but drops Block for a sender known to have left", async () => {
    renderItemWithProps({
      onReport: vi.fn(),
      onBlock: vi.fn(),
      isMember: () => false,
    });
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(
      screen.getByRole("menuitem", { name: "Report message" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: /^Block/ }),
    ).not.toBeInTheDocument();
  });

  it("drops Block for Frapp's own posts", async () => {
    renderItemWithProps({
      message: message({ sender_id: SYSTEM_SENDER_ID }),
      onReport: vi.fn(),
      onBlock: vi.fn(),
      isMember: everyoneIsMember,
    });
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(
      screen.queryByRole("menuitem", { name: /^Block/ }),
    ).not.toBeInTheDocument();
  });
});

// Chat density (`components.md` §11 § Density, #2252). Cozy is the layout
// above; compact drops the avatar and author line for a time gutter and a name
// that leads the body.
describe("MessageItem compact density", () => {
  afterEach(() => {
    act(() => setChatDensity("cozy"));
    window.localStorage.clear();
    resetChatDensityForTests();
  });

  it("gives every time the full date and time on hover, in each density (#6325)", () => {
    const full = new Date(2026, 7, 16, 17, 9)
      .toLocaleString(undefined, {
        month: "long",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
      .replace(/\u202f/g, " ");
    for (const density of ["compact", "bubbles"] as const) {
      act(() => setChatDensity(density));
      for (const showHeader of [true, false]) {
        const { container, unmount } = renderItemWithProps({ showHeader });
        const times = container.querySelectorAll("time");
        expect(times.length).toBeGreaterThan(0);
        for (const time of times) expect(time.title).toBe(full);
        unmount();
      }
    }
  });

  it("draws cozy until the member picks compact", () => {
    const { container } = renderItem(message());
    expect(container.querySelector('[data-slot="compact-time"]')).toBeNull();
    expect(screen.getByText("AC")).toBeInTheDocument();
  });

  it("reads a density stored by an earlier visit", () => {
    window.localStorage.setItem(CHAT_DENSITY_STORAGE_KEY, "compact");
    resetChatDensityForTests();
    const { container } = renderItem(message());
    expect(
      container.querySelector('[data-slot="compact-time"]'),
    ).not.toBeNull();
  });

  it("leads the body with the name and holds the time in the gutter", () => {
    act(() => setChatDensity("compact"));
    const { container } = renderItem(message());
    expect(screen.queryByText("AC")).toBeNull();
    const name = container.querySelector<HTMLElement>(
      '[data-slot="author-line"]',
    );
    expect(name?.textContent).toBe("Alice Chen");
    // The name floats ahead of the body inside one flow, so the text wraps
    // back under it.
    expect(name?.className).toContain("float-left");
    expect(name?.nextElementSibling?.getAttribute("data-slot")).toBe(
      "message-body",
    );
    expect(
      container.querySelector('[data-slot="compact-time"]')?.textContent,
    ).toBe("5:09 PM");
    expect(window.localStorage.getItem(CHAT_DENSITY_STORAGE_KEY)).toBe(
      "compact",
    );
  });

  it("flows a short message beside the floated name rather than in a box of its own (#6643)", () => {
    act(() => setChatDensity("compact"));
    const { container } = renderItem(message({ content: "yep see you in 10" }));
    const name = container.querySelector<HTMLElement>(
      '[data-slot="author-line"]',
    )!;
    // The body's box is dropped inside the name's block, so the message's
    // fit width counts the name and the text side by side. As a block of its
    // own the text wrapped at about half the column, or fell under the name.
    expect(name.parentElement!.className.split(/\s+/)).toEqual(
      expect.arrayContaining([
        "flow-root",
        "[&>[data-slot=message-body]]:contents",
      ]),
    );
    const body = name.nextElementSibling!;
    expect(body.getAttribute("data-slot")).toBe("message-body");
    // Only the body's own box is dropped: a block wrapped around its text
    // inside it would sit beside the name again and bring the wrap back.
    for (const child of body.children) {
      expect(["P", "SPAN", "A", "CODE", "MARK"]).toContain(child.tagName);
    }
  });

  it("sets the name one step above the body at 700 (#6642)", () => {
    act(() => setChatDensity("compact"));
    const { container } = renderItem(message());
    const name = container.querySelector<HTMLElement>(
      '[data-slot="author-line"]',
    );
    expect(name?.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["text-title", "font-bold"]),
    );
  });

  it("gives a follow-on no name, and reveals its time as cozy does", () => {
    act(() => setChatDensity("compact"));
    const { container } = renderItemWithProps({ showHeader: false });
    expect(container.querySelector('[data-slot="author-line"]')).toBeNull();
    expect(
      container.querySelector('[data-slot="gutter-time"]')?.className,
    ).toContain("opacity-0");
  });

  it("starts a run 8 below the row above and widens the gutter for the time", () => {
    const cozy = renderItem(message());
    const cozyRow =
      cozy.container.querySelector<HTMLElement>('[data-run="start"]');
    expect(cozyRow?.className).toContain("[--row-pt:1.25rem]");
    expect(cozyRow?.querySelector(".w-8")).not.toBeNull();
    cozy.unmount();

    act(() => setChatDensity("compact"));
    const { container } = renderItem(message());
    const row = container.querySelector<HTMLElement>('[data-run="start"]');
    expect(row?.className).toContain("[--row-pt:0.5rem]");
    expect(row?.className).not.toContain("[--row-pt:1.25rem]");
    expect(row?.querySelector(".w-14")).not.toBeNull();
  });

  it("puts the name on its own line above a message with no text", () => {
    act(() => setChatDensity("compact"));
    const { container } = renderItem(
      message({ content: "", attachment_count: 1 }),
    );
    const name = container.querySelector<HTMLElement>(
      '[data-slot="author-line"]',
    );
    expect(name?.textContent).toBe("Alice Chen");
    expect(name?.className).not.toContain("float-left");
  });
});

// #3726: a sender's name or photo, and an `@` chip that names one member, open
// that member's profile, as mobile's thread does. A role mention opens nothing.
describe("MessageItem opens profiles", () => {
  it("opens the author's profile from their name, a keyboard-reachable button", async () => {
    const onOpenProfile = vi.fn();
    renderItemWithProps({ onOpenProfile });

    const name = screen.getByRole("button", { name: "Alice Chen" });
    expect(name.tagName).toBe("BUTTON");
    fireEvent.click(name);
    expect(onOpenProfile).toHaveBeenCalledWith(OTHER, expect.any(HTMLElement));

    onOpenProfile.mockClear();
    name.focus();
    await userEvent.keyboard("{Enter}");
    expect(onOpenProfile).toHaveBeenCalledWith(OTHER, expect.any(HTMLElement));
  });

  it("opens the author's profile from their photo, which is not a second Tab stop", () => {
    const onOpenProfile = vi.fn();
    const { container } = renderItemWithProps({ onOpenProfile });

    const photo = container.querySelector<HTMLButtonElement>(
      '[data-slot="author-avatar"]',
    )!;
    expect(photo.tabIndex).toBe(-1);
    fireEvent.click(photo);
    expect(onOpenProfile).toHaveBeenCalledWith(OTHER, expect.any(HTMLElement));
  });

  it("does not toggle the row's action bar when the name is clicked", () => {
    const onToggleTapReveal = vi.fn();
    renderItemWithProps({ onOpenProfile: vi.fn(), onToggleTapReveal });
    fireEvent.click(screen.getByRole("button", { name: "Alice Chen" }));
    expect(onToggleTapReveal).not.toHaveBeenCalled();
  });

  it("draws plain names where no profile can open", () => {
    const onOpenProfile = vi.fn();
    // Frapp's own post.
    const { unmount } = renderItemWithProps({
      onOpenProfile,
      message: message({ sender_id: SYSTEM_SENDER_ID }),
    });
    expect(
      screen.queryByRole("button", { name: "Frapp" }),
    ).not.toBeInTheDocument();
    unmount();
    // A sender the roster no longer lists (they left the chapter).
    renderItemWithProps({ onOpenProfile, nameFor: () => null });
    expect(
      screen.queryByRole("button", { name: /^Member / }),
    ).not.toBeInTheDocument();
  });

  it("draws a plain name on a surface with no profile sheet", () => {
    renderItem(message());
    expect(
      screen.queryByRole("button", { name: "Alice Chen" }),
    ).not.toBeInTheDocument();
  });

  it("opens the profile of a member an @ chip names", async () => {
    const onOpenProfile = vi.fn();
    renderItemWithProps({
      onOpenProfile,
      message: message({
        content: "ask @AliceChen about it",
        mentions: [OTHER],
      }),
    });

    const chip = screen.getByRole("button", { name: "@AliceChen" });
    // The mark still paints the chip; the button sits inside it.
    expect(chip.closest("mark")).toHaveAttribute("data-mention", "AliceChen");
    fireEvent.click(chip);
    expect(onOpenProfile).toHaveBeenCalledWith(OTHER, expect.any(HTMLElement));

    onOpenProfile.mockClear();
    chip.focus();
    await userEvent.keyboard(" ");
    expect(onOpenProfile).toHaveBeenCalledWith(OTHER, expect.any(HTMLElement));
  });

  it("opens nothing from a role mention", () => {
    const onOpenProfile = vi.fn();
    const { container } = renderItemWithProps({
      onOpenProfile,
      // `@Brothers` reached Alice as one of its holders, so it chips, but it
      // names no single member.
      message: message({ content: "hey @Brothers", mentions: [OTHER] }),
    });

    const chip = container.querySelector('[data-mention="Brothers"]');
    expect(chip?.tagName).toBe("MARK");
    expect(chip?.querySelector("button")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "@Brothers" }),
    ).not.toBeInTheDocument();
  });

  it("opens nothing from a member the message did not notify", () => {
    renderItemWithProps({
      onOpenProfile: vi.fn(),
      nameFor: (id) =>
        id === OTHER ? "Alice Chen" : id === VIEWER ? "Morgan" : null,
      // Only Alice was resolved; `@Morgan` is plain text or a plain chip.
      message: message({
        content: "@AliceChen and @Morgan",
        mentions: [OTHER],
      }),
    });
    expect(
      screen.getByRole("button", { name: "@AliceChen" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "@Morgan" }),
    ).not.toBeInTheDocument();
  });
});

// Bubbles (§11 § Bubbles, #3787): an opt-in, per browser or per channel.
describe("MessageItem bubbles", () => {
  afterEach(() => {
    act(() => {
      setChatDensity("cozy");
      setChannelDensity("chan-1", null);
    });
    window.localStorage.clear();
    resetChatDensityForTests();
  });

  it("puts others on the left in a card bubble, with the name above", () => {
    act(() => setChatDensity("bubbles"));
    const { container } = renderItemWithProps({ endsRun: true });
    const row = container.querySelector('[data-density="bubbles"]');
    expect(row?.getAttribute("data-side")).toBe("other");
    const bubble = container.querySelector('[data-slot="message-bubble"]');
    expect(bubble?.className).toContain("bg-card");
    expect(
      container.querySelector('[data-slot="author-line"]')?.textContent,
    ).toContain("Alice Chen");
    // The avatar sits under the stack's last bubble.
    expect(screen.getByText("AC")).toBeInTheDocument();
  });

  it("sets the name bold at the body size and starts a stack 16 below (#6642)", () => {
    act(() => setChatDensity("bubbles"));
    const { container } = renderItemWithProps({ endsRun: true });
    const name = container.querySelector('[data-slot="author-line"]')
      ?.firstElementChild as HTMLElement;
    expect(name.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["text-body", "font-bold"]),
    );
    expect(
      container.querySelector('[data-density="bubbles"]')?.className,
    ).toContain("[--row-pt:1rem]");
  });

  it("puts the viewer's own on the right in the accent, with no name", () => {
    act(() => setChatDensity("bubbles"));
    const { container } = renderItemWithProps({
      message: message({ sender_id: VIEWER }),
    });
    expect(
      container
        .querySelector('[data-density="bubbles"]')
        ?.getAttribute("data-side"),
    ).toBe("self");
    const bubble = container.querySelector('[data-slot="message-bubble"]');
    expect(bubble?.className).toContain("bg-primary");
    // The body sets its own text color, so only these descendant overrides
    // put the contrast color on it; the bubble's own class never reaches it.
    expect(bubble?.className).toContain(
      "[&_[data-slot=message-body]]:text-primary-foreground",
    );
    expect(bubble?.className).toContain(
      "[&_[data-slot=message-trailing]]:text-primary-foreground",
    );
    expect(bubble?.className).toContain("[&_code]:text-foreground");
    expect(
      container.querySelector('[data-slot="author-line"]')?.textContent,
    ).not.toContain("You");
  });

  it("tucks a stacked bubble's corners and holds the avatar for the last", () => {
    act(() => setChatDensity("bubbles"));
    const { container } = renderItemWithProps({
      showHeader: false,
      endsRun: false,
    });
    const bubble = container.querySelector('[data-slot="message-bubble"]');
    expect(bubble?.className).toContain("rounded-tl-[6px]");
    expect(bubble?.className).toContain("rounded-bl-[6px]");
    expect(container.querySelector('[data-slot="author-line"]')).toBeNull();
    expect(screen.queryByText("AC")).toBeNull();
    // Its own time waits beside it, revealed with the row.
    const time = container.querySelector('[data-slot="gutter-time"]');
    expect(time?.className).toContain("opacity-0");
  });

  it("caps the bubble's width on the extent, not inside it", () => {
    act(() => setChatDensity("bubbles"));
    const { container } = renderItemWithProps();
    const extent = container.querySelector('[data-slot="message-extent"]');
    expect(extent?.className).toContain("max-w-[min(36rem,85%)]");
  });

  it("puts reactions on the bubble's corner", () => {
    act(() => setChatDensity("bubbles"));
    const { container } = renderItemWithProps({
      message: message({ reactions: { "👍": [OTHER] } }),
    });
    const corner = container.querySelector('[data-slot="bubble-reactions"]');
    expect(corner).not.toBeNull();
    expect(corner?.className).toContain("-mt-3.5");
  });

  it("draws bubbles in one channel the member pinned, and only there", () => {
    act(() => setChannelDensity("chan-1", "bubbles"));
    const { container } = renderItemWithProps();
    expect(container.querySelector('[data-density="bubbles"]')).not.toBeNull();
    const other = renderItemWithProps({
      message: message({ id: "msg-2", channel_id: "chan-2" }),
    });
    expect(
      other.container.querySelector('[data-density="bubbles"]'),
    ).toBeNull();
  });
});

// #4095 (FRAPP-WEB-8): an unsent row's id is its `client_message_id`, which the
// server never uses, so its files must not be asked for until it is confirmed.
describe("MessageItem attachments on an unsent row", () => {
  it.each(["pending", "failed", "unconfirmed"] as const)(
    "tells the list a %s row is not the server's yet",
    (status) => {
      attachmentProps.length = 0;
      renderItem(
        message({
          id: "client-1",
          sender_id: VIEWER,
          attachment_count: 1,
          _status: status,
        }),
      );
      expect(attachmentProps.at(-1)).toMatchObject({
        messageId: "client-1",
        confirmed: false,
      });
    },
  );

  it("lets a confirmed row fetch its files", () => {
    attachmentProps.length = 0;
    renderItem(message({ attachment_count: 1 }));
    expect(attachmentProps.at(-1)).toMatchObject({
      messageId: "msg-1",
      confirmed: true,
    });
  });
});

/**
 * Threads (#3785; tests from #4034): the row's Start thread control and the
 * parent's chip are the two ways into a thread, and both hand the row's
 * message to `onOpenThread`.
 */
describe("MessageItem thread entry points", () => {
  it("offers Start thread right after Reply, and opens the row's thread", async () => {
    const onOpenThread = vi.fn();
    const msg = message();
    renderItemWithProps({ message: msg, onReply: vi.fn(), onOpenThread });

    const actions = screen.getByRole("group", { name: "Message actions" });
    const names = Array.from(actions.querySelectorAll("button")).map((b) =>
      b.getAttribute("aria-label"),
    );
    expect(names.indexOf("Start thread")).toBe(names.indexOf("Reply") + 1);

    await userEvent.click(screen.getByRole("button", { name: "Start thread" }));
    expect(onOpenThread).toHaveBeenCalledWith(msg);
  });

  it("opens the thread from the parent's chip, which replaces Start thread", async () => {
    const onOpenThread = vi.fn();
    const parent = message({
      thread: {
        reply_count: 3,
        last_reply_at: null,
        recent_sender_ids: [OTHER],
      },
    } as Partial<ChatMessage>);
    renderItemWithProps({ message: parent, onOpenThread });

    expect(
      screen.queryByRole("button", { name: "Start thread" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /3 replies.*Open thread/ }),
    );
    expect(onOpenThread).toHaveBeenCalledWith(parent);
  });

  describe("the card's latest-reply preview (#4297)", () => {
    const BLOCKED_REPLIER = "33333333-3333-4333-8333-333333333333";
    const parentWith = (sender_id: string, evaluated = true) =>
      message({
        _blockEvaluated: evaluated,
        thread: {
          reply_count: 2,
          last_reply_at: null,
          recent_sender_ids: [sender_id],
          last_reply: {
            id: "reply-9",
            sender_id,
            content: "grill is in my **garage**",
            kind: "text",
            attachment_count: 0,
            created_at: "2026-11-11T20:00:00.000Z",
            sender_blocked: false,
          },
        },
      } as Partial<ChatMessage>);

    it("shows the replier's first name and words, flattened", () => {
      const { container } = renderItemWithProps({
        message: parentWith(OTHER),
        onOpenThread: vi.fn(),
      });
      const line = container.querySelector('[data-slot="thread-preview"]');
      expect(line).toHaveTextContent("Alicegrill is in my garage");
      expect(
        screen.getByRole("button", {
          name: "2 replies, latest from Alice: grill is in my garage. Open thread",
        }),
      ).toBeInTheDocument();
    });

    it("says You for the viewer's own reply", () => {
      const { container } = renderItemWithProps({
        message: parentWith(VIEWER),
        onOpenThread: vi.fn(),
      });
      expect(
        container.querySelector('[data-slot="thread-preview"]'),
      ).toHaveTextContent(/Yougrill/);
    });

    it("draws none for a replier the viewer blocked, and keeps the card", () => {
      const { container } = renderItemWithProps({
        message: parentWith(BLOCKED_REPLIER, false),
        onOpenThread: vi.fn(),
        blockState: { ...NOBODY_BLOCKED, ids: new Set([BLOCKED_REPLIER]) },
      });
      expect(
        container.querySelector('[data-slot="thread-preview"]'),
      ).toBeNull();
      expect(screen.queryByText(/garage/)).not.toBeInTheDocument();
      expect(
        container.querySelector('[data-slot="thread-card"]'),
      ).toBeInTheDocument();
    });
  });

  it("passes the viewer's new replies to the card (#4297)", () => {
    renderItemWithProps({
      message: message({
        thread: { reply_count: 3, last_reply_at: null, recent_sender_ids: [] },
      } as Partial<ChatMessage>),
      onOpenThread: vi.fn(),
      threadUnread: 2,
    });
    expect(
      screen.getByRole("button", { name: "3 replies, 2 new. Open thread" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["cozy", 1],
    ["compact", 0],
    ["bubbles", 0],
  ] as const)(
    "runs a connector from the photo to the card in %s only (#4297)",
    (density, spines) => {
      act(() => setChatDensity(density));
      const { container } = renderItemWithProps({
        message: message({
          thread: {
            reply_count: 3,
            last_reply_at: null,
            recent_sender_ids: [],
          },
        } as Partial<ChatMessage>),
        onOpenThread: vi.fn(),
      });
      expect(
        container.querySelectorAll('[data-slot="thread-spine"]').length,
      ).toBe(spines);
      act(() => setChatDensity("cozy"));
    },
  );

  it("offers neither where threads aren't (no onOpenThread)", () => {
    renderItemWithProps({
      message: message({
        thread: { reply_count: 2, last_reply_at: null, recent_sender_ids: [] },
      } as Partial<ChatMessage>),
    });
    expect(
      screen.queryByRole("button", { name: "Start thread" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Open thread/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("2 replies")).toBeInTheDocument();
  });
});

/** The Holiday season's flair (#6149): stubbed off in `tests/setup.ts`. */
describe("MessageItem in the Holiday season", () => {
  afterEach(() => vi.mocked(useHolidayFlairOn).mockReturnValue(false));

  it("tips a Santa hat onto the author's photo and puts holly after the name", () => {
    vi.mocked(useHolidayFlairOn).mockReturnValue(true);
    renderItem(message());
    expect(screen.getByTestId("holiday-santa-hat")).toBeInTheDocument();
    expect(screen.getByTestId("holiday-holly")).toBeInTheDocument();
  });

  it("dresses no system post", () => {
    vi.mocked(useHolidayFlairOn).mockReturnValue(true);
    renderItem(
      message({ sender_id: SYSTEM_SENDER_ID, kind: "system_audit" }),
      () => null,
    );
    expect(screen.queryByTestId("holiday-santa-hat")).toBeNull();
    expect(screen.queryByTestId("holiday-holly")).toBeNull();
  });

  it("draws none of it out of season", () => {
    renderItem(message());
    expect(screen.queryByTestId("holiday-santa-hat")).toBeNull();
    expect(screen.queryByTestId("holiday-holly")).toBeNull();
  });

  it("puts a menorah lit to the night in the holly's place during Hanukkah, and keeps the hat (#6521)", () => {
    vi.mocked(useHolidayFlairOn).mockReturnValue(true);
    vi.mocked(useHanukkahCandlesOn).mockReturnValue(3);
    try {
      renderItem(message());
      expect(screen.getByTestId("holiday-santa-hat")).toBeInTheDocument();
      const menorah = screen.getByTestId("holiday-menorah-3");
      // Foot, stem, bar, shamash and its flame, eight candles, three flames.
      expect(menorah.querySelectorAll("path")).toHaveLength(5 + 8 + 3);
      expect(screen.queryByTestId("holiday-holly")).toBeNull();
    } finally {
      vi.mocked(useHanukkahCandlesOn).mockReturnValue(null);
    }
  });
});

describe("MessageItem chat hint (#6299)", () => {
  afterEach(() => resetChatHintsForTest());

  const hint = {
    status: "on_calendar" as const,
    event: {
      id: "e1",
      name: "Cabinet Meeting",
      start_time: new Date(2026, 7, 17, 21).toISOString(),
      end_time: new Date(2026, 7, 17, 22).toISOString(),
    },
  };

  function renderWithClient(props: Partial<MessageItemProps>) {
    return render(
      <FrappClientProvider client={{ POST: vi.fn() } as never}>
        <div role="list">
          <MessageItem
            blockState={NOBODY_BLOCKED}
            message={message()}
            viewerId={VIEWER}
            showHeader
            nameFor={nameFor}
            onReact={vi.fn()}
            onUnreact={vi.fn()}
            isTapRevealed={false}
            onToggleTapReveal={vi.fn()}
            {...props}
          />
        </div>
      </FrappClientProvider>,
    );
  }

  it("draws the hint under the viewer's own message", () => {
    seedChatHintForTest("msg-1", hint);
    renderWithClient({ message: message({ sender_id: VIEWER }) });

    expect(screen.getByTestId("chat-hint")).toBeTruthy();
  });

  it("never under anyone else's", () => {
    seedChatHintForTest("msg-1", hint);
    renderWithClient({ message: message({ sender_id: OTHER }) });

    expect(screen.queryByTestId("chat-hint")).toBeNull();
  });

  it("not on the thread panel's copy", () => {
    seedChatHintForTest("msg-1", hint);
    renderWithClient({ message: message({ sender_id: VIEWER }), noHint: true });
    expect(screen.queryByTestId("chat-hint")).toBeNull();
  });

  it("not once the message is deleted", () => {
    seedChatHintForTest("msg-1", hint);
    renderWithClient({
      message: message({ sender_id: VIEWER, is_deleted: true }),
    });
    expect(screen.queryByTestId("chat-hint")).toBeNull();
  });
});

describe("who reacted, on a chip's hover (#6627)", () => {
  const BLOCKED = "33333333-3333-4333-8333-333333333333";
  const thumbs = reactionActionType("\u{1F44D}");

  it("names reactors from the roster, You first, never a blocked member", async () => {
    renderItemWithProps({
      message: message({ reactions: { [thumbs]: [OTHER, BLOCKED, VIEWER] } }),
      blockState: blockState("ready", { ids: [BLOCKED] }),
    });
    const chip = screen.getByRole("button", {
      name: /\u{1F44D} reaction, 2, including you/u,
    });
    act(() => chip.focus());
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Reacted with \u{1F44D} by You and Alice Chen",
    );
  });
});
