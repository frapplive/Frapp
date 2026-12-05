import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChannels: () => ({ data: page.channels, isPending: page.pending }),
  useMemberDisplayNames: () => ({
    byId: { u1: "Elias Brandt", u2: "Maya Kim" },
  }),
}));

beforeEach(() => {
  // cmdk scrolls its highlighted row into view, which jsdom doesn't have.
  Element.prototype.scrollIntoView = vi.fn();
  page.pending = false;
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
    expect(offered()).toEqual(["general", "rides", "Maya Kim"]);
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
});
