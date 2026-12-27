import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FORWARD_NO_DESTINATIONS,
  FORWARD_NO_MATCHES,
  FORWARD_SEARCH_PLACEHOLDER,
  FORWARD_SHEET_TITLE,
} from "@repo/hooks/forward-destinations";
import { ForwardPicker } from "./forward-picker";

/**
 * Forward's picker (#6524): it asks only where. Which conversations it may
 * offer and how the search narrows them is `forward-destinations.spec.ts`'s;
 * here, that it lists them, that a pick is the commit, and that there is
 * nothing to write a note in.
 */
const page = vi.hoisted(() => ({
  channels: [] as unknown[],
  pending: false,
  failed: false,
  refetch: vi.fn(),
}));

// The list's reads, where the shared hook makes them
// (`@repo/hooks/use-forward-destinations`, #7062): the barrel's names don't
// reach a hook that imports its siblings by path.
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useChannels: () => ({
    data: page.failed ? undefined : page.channels,
    isPending: page.pending,
    isError: page.failed,
    error: page.failed
      ? Object.assign(new Error("no answer"), { status: 503 })
      : null,
    isFetching: false,
    refetch: page.refetch,
  }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    byId: { u1: "Elias Brandt", u2: "Maya Kim" },
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

beforeEach(() => {
  // cmdk scrolls its highlighted row into view, which jsdom doesn't have.
  Element.prototype.scrollIntoView = vi.fn();
  page.pending = false;
  page.failed = false;
  page.refetch = vi.fn();
  page.channels = [
    { id: "c1", name: "general", type: "PUBLIC" },
    { id: "c2", name: "rides", type: "PUBLIC" },
    { id: "c3", name: "announcements", type: "PUBLIC", can_post: false },
    { id: "c4", name: "chapter-audit", type: "PUBLIC", is_audit_log: true },
    { id: "d1", name: "", type: "DM", member_ids: ["u1", "u2"] },
    { id: "d2", name: "", type: "DM", member_ids: ["u1", "u3"], hidden: true },
  ];
});
afterEach(cleanup);

function open(props: Partial<Parameters<typeof ForwardPicker>[0]> = {}): {
  onPick: ReturnType<typeof vi.fn>;
  onClose: ReturnType<typeof vi.fn>;
} {
  const onPick = vi.fn();
  const onClose = vi.fn();
  render(
    <ForwardPicker
      open
      viewerId="u1"
      onPick={onPick}
      onClose={onClose}
      {...props}
    />,
  );
  return { onPick, onClose };
}

const dialog = () => screen.getByRole("dialog", { name: FORWARD_SHEET_TITLE });
const offered = () =>
  within(dialog())
    .queryAllByRole("option")
    .map((option) => option.textContent);

describe("Forward to (#6524)", () => {
  it("lists where the member can post, channels then people, and asks for nothing else", () => {
    open();
    // A person's has their face's letters before their name.
    expect(offered()).toEqual(["general", "rides", "MKMaya Kim"]);
    // Only the search to type in: the note is written in the composer.
    expect(within(dialog()).getAllByRole("combobox")).toHaveLength(1);
    expect(within(dialog()).queryByRole("textbox")).toBeNull();
    expect(within(dialog()).queryByRole("button")).toBeNull();
    expect(
      within(dialog()).getByPlaceholderText(FORWARD_SEARCH_PLACEHOLDER),
    ).toHaveFocus();
  });

  it("narrows as it is typed in, and says when nothing matches", async () => {
    const user = userEvent.setup();
    open();
    await user.keyboard("ri");
    expect(offered()).toEqual(["rides"]);
    await user.keyboard("zz");
    expect(offered()).toEqual([]);
    expect(within(dialog()).getByRole("status")).toHaveTextContent(
      FORWARD_NO_MATCHES,
    );
  });

  it("a pick is the commit: it closes and hands the conversation on", async () => {
    const user = userEvent.setup();
    const { onPick, onClose } = open();
    await user.click(within(dialog()).getByRole("option", { name: "rides" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onPick).toHaveBeenCalledWith({
      id: "c2",
      label: "#rides",
      direct: false,
    });
  });

  it("picks with the arrows and Enter from the search", async () => {
    const user = userEvent.setup();
    const { onPick } = open();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "c2" }));
  });

  it("closes on Escape with nothing picked", async () => {
    const user = userEvent.setup();
    const { onPick, onClose } = open();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("says so where there is nowhere to post", () => {
    page.channels = [
      { id: "c3", name: "announcements", type: "PUBLIC", can_post: false },
    ];
    open();
    expect(within(dialog()).getByRole("status")).toHaveTextContent(
      FORWARD_NO_DESTINATIONS,
    );
  });

  it("says the list couldn't be read, with a way to read it again, never that there is nowhere to post", async () => {
    page.failed = true;
    open();
    expect(within(dialog()).queryByText(FORWARD_NO_DESTINATIONS)).toBeNull();
    await userEvent.click(within(dialog()).getByRole("button"));
    expect(page.refetch).toHaveBeenCalledOnce();
  });

  it("waits on the people a To tell offers, and says when they couldn't be read (#7531)", async () => {
    page.channels = [];
    const retry = vi.fn();
    const { unmount } = render(
      <ForwardPicker
        open
        viewerId="u1"
        people={[]}
        peopleRead={{ loading: true, failed: false }}
        onPick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    // Loading: never "nowhere to post", though no person is listed yet.
    expect(within(dialog()).queryByRole("status")).toBeNull();
    unmount();
    render(
      <ForwardPicker
        open
        viewerId="u1"
        people={[]}
        peopleRead={{ loading: false, failed: true, retry }}
        onPick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(within(dialog()).queryByText(FORWARD_NO_DESTINATIONS)).toBeNull();
    await userEvent.click(within(dialog()).getByRole("button"));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("leaves the focus where the pick put it, and gives it back to what opened it on a close without one", async () => {
    const user = userEvent.setup();
    // A pick hands the focus on as the conversation does to its composer:
    // in an effect of the render that closes the picker.
    function Opened() {
      const [shown, setShown] = useState(false);
      const [picked, setPicked] = useState(0);
      const composer = useRef<HTMLInputElement>(null);
      useEffect(() => {
        if (picked) composer.current?.focus();
      }, [picked]);
      return (
        <>
          <button onClick={() => setShown(true)}>opener</button>
          <input ref={composer} aria-label="composer" />
          <ForwardPicker
            open={shown}
            viewerId="u1"
            onPick={() => setPicked((count) => count + 1)}
            onClose={() => setShown(false)}
          />
        </>
      );
    }
    render(<Opened />);
    const opener = screen.getByRole("button", { name: "opener" });
    await user.click(opener);
    await user.keyboard("{Enter}");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByLabelText("composer")).toHaveFocus();
    await user.click(opener);
    await user.keyboard("{Escape}");
    await vi.waitFor(() => expect(opener).toHaveFocus());
  });
});
