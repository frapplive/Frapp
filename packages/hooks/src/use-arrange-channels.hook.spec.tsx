/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ARRANGE_CHANNELS_WORDS as WORDS,
  arrangeEntries,
  moveChannelEntry,
  placeCategory,
} from "./channel-arrange";
import { createHookWrapper } from "./test-utils";
import { useArrangeChannels } from "./use-arrange-channels";
import { useCategories, useChannels } from "./use-chat";

type Row = {
  id: string;
  name: string;
  type: string;
  category_id: string | null;
  display_order: number;
};
type Said = {
  line: string;
  action?: { label: string; onAction: () => void };
};
type Order = { category_id: string | null; channel_ids: string[] };

/** The chapter as the server holds it: the two order routes write it. */
function chapter() {
  const row = (id: string, category_id: string | null, order: number): Row => ({
    id,
    name: id,
    type: "PUBLIC",
    category_id,
    display_order: order,
  });
  const server = {
    channels: [
      row("general", null, 0),
      row("random", null, 1),
      row("rides", null, 2),
      row("board", "exec", 0),
    ],
    categories: [
      { id: "exec", name: "Exec" },
      { id: "social", name: "Social" },
      { id: "trips", name: "Trips" },
    ],
    refuse: false,
  };
  const ok = <T,>(data: T) => ({ data, error: undefined });
  const client = {
    GET: vi.fn(async (path: string) =>
      ok(
        path === "/v1/channels"
          ? server.channels.map((each) => ({ ...each }))
          : path === "/v1/channels/categories/list"
            ? [...server.categories]
            : [],
      ),
    ),
    PUT: vi.fn(async (path: string, { body }: { body: object }) => {
      if (server.refuse)
        return { data: undefined, error: { statusCode: 503, message: "no" } };
      if (path === "/v1/channels/order") {
        const { category_id, channel_ids } = body as Order;
        server.channels = server.channels.map((each) => {
          const at = channel_ids.indexOf(each.id);
          return at < 0 ? each : { ...each, category_id, display_order: at };
        });
      } else {
        const { category_ids } = body as { category_ids: string[] };
        server.categories = category_ids.map((id) =>
          server.categories.find((each) => each.id === id)!,
        );
      }
      return ok({ success: true });
    }),
  };
  return { server, client };
}

async function mounted() {
  const { server, client } = chapter();
  const toast = vi.fn<(said: Said) => number>(() => 1);
  const errorToast = vi.fn<(said: Said) => number>(() => 1);
  const { result } = renderHook(
    () => ({
      arrange: useArrangeChannels({ toast, errorToast }),
      channels: useChannels().data as Row[] | undefined,
      categories: useCategories().data as
        { id: string; name: string }[] | undefined,
    }),
    { wrapper: createHookWrapper({ client, chapterId: "chapter-1" }) },
  );
  await waitFor(() => {
    expect(result.current.channels).toBeDefined();
    expect(result.current.categories).toBeDefined();
  });
  const entries = () =>
    arrangeEntries(result.current.channels!, result.current.categories!);
  /** The list an officer reads: each heading, then its channels. */
  const drawn = () =>
    entries()
      .map((each) => (each.kind === "heading" ? `[${each.label}]` : each.name))
      .join(" ");
  const at = (name: string) =>
    entries().findIndex((each) =>
      each.kind === "heading" ? each.label === name : each.name === name,
    );
  const moveChannel = (name: string, to: number) =>
    act(() =>
      result.current.arrange.moveChannel(
        entries(),
        moveChannelEntry(entries(), at(name), to)!,
      ),
    );
  const moveCategory = (id: string, place: number) => {
    const before = result.current.categories!;
    return act(() =>
      result.current.arrange.moveCategory(
        before,
        placeCategory(before, id, place)!,
      ),
    );
  };
  const undo = async () => {
    const { action } = toast.mock.lastCall![0];
    expect(action!.label).toBe("Undo");
    await act(async () => action!.onAction());
  };
  return {
    server,
    client,
    toast,
    errorToast,
    drawn,
    at,
    moveChannel,
    moveCategory,
    undo,
  };
}

const START = "[Channels] general random rides [Exec] board [Social] [Trips]";

describe("useArrangeChannels", () => {
  it("says what moved once it is saved, and Undo puts a category back", async () => {
    const { drawn, moveCategory, toast, undo, client } = await mounted();
    expect(drawn()).toBe(START);

    await moveCategory("exec", 2);
    expect(toast.mock.lastCall![0].line).toBe("Moved Exec");
    await waitFor(() =>
      expect(drawn()).toBe(
        "[Channels] general random rides [Social] [Trips] [Exec] board",
      ),
    );

    await undo();
    await waitFor(() => expect(drawn()).toBe(START));
    expect(client.PUT.mock.calls.map(([, { body }]) => body)).toEqual([
      { category_ids: ["social", "trips", "exec"] },
      { category_ids: ["exec", "social", "trips"] },
    ]);
  });

  it("puts a channel back in the category it came from", async () => {
    const { drawn, moveChannel, toast, undo, at } = await mounted();
    await moveChannel("random", at("board"));
    expect(toast.mock.lastCall![0].line).toBe("Moved random");
    await waitFor(() =>
      expect(drawn()).toBe(
        "[Channels] general rides [Exec] board random [Social] [Trips]",
      ),
    );
    await undo();
    await waitFor(() => expect(drawn()).toBe(START));
  });

  it("undoes its own move and leaves one someone else made since", async () => {
    const { drawn, moveCategory, undo, server, moveChannel } = await mounted();
    await moveCategory("exec", 2);
    // Someone else puts Trips first; it comes with the next read.
    server.categories = ["trips", "social", "exec"].map((id) =>
      server.categories.find((each) => each.id === id)!,
    );
    const said = drawn();
    await moveChannel("rides", 1);
    await waitFor(() => expect(drawn()).not.toBe(said));
    await undo();
    await waitFor(() =>
      expect(drawn()).toBe(
        "[Channels] general random rides [Trips] [Social] [Exec] board",
      ),
    );
  });

  it("puts a refused move back, and says so with no Undo", async () => {
    const { drawn, moveCategory, toast, errorToast, server } = await mounted();
    server.refuse = true;
    await moveCategory("exec", 2);
    expect(drawn()).toBe(START);
    expect(toast).not.toHaveBeenCalled();
    expect(errorToast.mock.lastCall![0].line).toContain(
      WORDS.categoryFailed.replace(/\.$/, ""),
    );
  });

  it("says so when an Undo can't be made", async () => {
    const { moveCategory, undo, errorToast, server, drawn } = await mounted();
    await moveCategory("exec", 2);
    await waitFor(() => expect(drawn()).not.toBe(START));
    const after = drawn();
    server.refuse = true;
    await undo();
    await waitFor(() => expect(errorToast).toHaveBeenCalled());
    expect(errorToast.mock.lastCall![0].line).toContain(WORDS.undoFailed);
    expect(drawn()).toBe(after);
  });

  it("says so when what moved is gone", async () => {
    const { moveChannel, toast, errorToast, server, at, drawn } =
      await mounted();
    await moveChannel("random", at("board"));
    const { action } = toast.mock.lastCall![0];
    // Someone deletes it; it goes with the next read.
    server.channels = server.channels.filter((each) => each.id !== "random");
    await moveChannel("rides", 1);
    await waitFor(() => expect(drawn()).not.toContain("random"));
    await act(async () => action!.onAction());
    expect(errorToast.mock.lastCall![0].line).toBe(`${WORDS.undoFailed}.`);
  });
});
