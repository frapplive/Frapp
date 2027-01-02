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
  spoken?: string;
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
  const moveChannel = async (name: string, to: number) => {
    const now = entries();
    const moved = moveChannelEntry(now, at(name), to);
    await act(async () => {
      expect(result.current.arrange.moveChannel(now, moved)).toBe("");
    });
  };
  const moveCategory = async (id: string, place: number) => {
    const before = result.current.categories!;
    const moved = placeCategory(before, id, place);
    await act(async () => {
      expect(result.current.arrange.moveCategory(before, moved)).toBe("");
    });
  };
  const undo = async () => {
    const { action } = toast.mock.lastCall![0];
    expect(action!.label).toBe("Undo");
    await act(async () => action!.onAction());
  };
  return {
    server,
    client,
    arrange: () => result.current.arrange,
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
    expect(toast.mock.lastCall![0]).toMatchObject({
      line: "Moved Exec",
      spoken: "Exec moved to 3 of 3 categories",
    });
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
    expect(toast.mock.lastCall![0]).toMatchObject({
      line: "Moved random",
      spoken: "random moved to 2 of 2 in Exec",
    });
    await waitFor(() =>
      expect(drawn()).toBe(
        "[Channels] general rides [Exec] board random [Social] [Trips]",
      ),
    );
    await undo();
    await waitFor(() => expect(drawn()).toBe(START));
  });

  it("undoes its own move and leaves one someone else made since", async () => {
    const { drawn, moveCategory, undo, server } = await mounted();
    await moveCategory("exec", 2);
    await waitFor(() => expect(drawn()).toContain("[Trips] [Exec] board"));
    // Someone else puts Trips first. Nothing tells this list.
    server.categories = ["trips", "social", "exec"].map((id) =>
      server.categories.find((each) => each.id === id)!,
    );
    await undo();
    // Exec is back over Social, and Trips stays first.
    await waitFor(() =>
      expect(server.categories.map((each) => each.id)).toEqual([
        "trips",
        "exec",
        "social",
      ]),
    );
    await waitFor(() =>
      expect(drawn()).toBe(
        "[Channels] general random rides [Trips] [Exec] board [Social]",
      ),
    );
  });

  it("leaves a channel someone else has since moved out of its category", async () => {
    const { drawn, moveChannel, undo, server, at } = await mounted();
    await moveChannel("random", at("board"));
    await waitFor(() => expect(drawn()).toContain("[Exec] board random"));
    const rides = server.channels.find((each) => each.id === "rides")!;
    rides.category_id = "trips";
    await undo();
    await waitFor(() =>
      expect(drawn()).toBe(
        "[Channels] general random [Exec] board [Social] [Trips] rides",
      ),
    );
    expect(rides.category_id).toBe("trips");
  });

  it("takes no move that goes nowhere", async () => {
    const { client, arrange } = await mounted();
    expect(arrange().moveChannel([], null)).toBe(false);
    expect(arrange().moveCategory([], null)).toBe(false);
    expect(client.PUT).not.toHaveBeenCalled();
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
    const { moveChannel, undo, errorToast, server, at, drawn } =
      await mounted();
    await moveChannel("random", at("board"));
    server.channels = server.channels.filter((each) => each.id !== "random");
    await undo();
    await waitFor(() => expect(errorToast).toHaveBeenCalled());
    expect(errorToast.mock.lastCall![0].line).toBe(`${WORDS.undoFailed}.`);
    expect(drawn()).not.toContain("random");
  });
});
