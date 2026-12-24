import { createElement, type ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MEETING_NOTES_MAX_LENGTH } from "@repo/validation";
import { notesServer as server } from "./meeting-notes-fixtures";

vi.mock("./use-frapp-client", async () => {
  const { notesServer } = await import("./meeting-notes-fixtures");
  return {
    useFrappClient: () => notesServer,
    useActiveChapterId: () => "chapter-1",
  };
});
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: undefined }),
}));
vi.mock("./chapter-gates", () => ({
  useMeetingsOn: () => true,
  useChatOnly: () => false,
}));
vi.mock("./use-user", () => ({
  useViewerUserId: () => "me",
  usePermissionList: () => ["meetings:record"],
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({ nameFor: () => null }),
}));

import { useSendMeetingTranscript } from "./meeting-transcript";
import { useMinutesStartCard } from "./minutes-not-yet";
import { mergeNotes } from "./merge-notes";
import { NOTES_SAVE_AFTER_MS } from "./notes-autosave";
import { useSaveMeetingNotes } from "./use-meetings";

/**
 * The start card and the head's Start minutes menu write one member's notes
 * on one meeting (#8475). Real queries and mutations over a fake server, so
 * what is asserted is what the server is left holding.
 */
describe("the start card, when its notes are written somewhere else", () => {
  let queryClient: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);

  beforeEach(() => {
    vi.useFakeTimers();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    server.reset("Dues talk");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

  async function mount({ loads = true } = {}) {
    const page = renderHook(
      () => ({
        card: useMinutesStartCard({
          eventId: "e1",
          eventName: "Chapter",
          eventStart: "2026-12-15T23:00:00Z",
          meetingId: "m1",
          role: "author",
        }),
        menu: useSendMeetingTranscript(),
      }),
      { wrapper },
    );
    await settle(10);
    expect(page.result.current.card.loadingNotes).toBe(false);
    expect(page.result.current.card.notesError === null).toBe(loads);
    return page;
  }
  type Page = Awaited<ReturnType<typeof mount>>;
  const type = (page: Page, text: string) =>
    act(() => page.result.current.card.change(text));
  const upload = async (page: Page) => {
    await act(async () => {
      const sent = page.result.current.menu.send({
        meetingId: "m1",
        eventStart: "2026-12-15T23:00:00Z",
        transcript: "Tess: Call to order",
      });
      await vi.advanceTimersByTimeAsync(10);
      expect(await sent).toMatchObject({ ok: false });
    });
    await settle(10);
  };

  it("gives no box over saved notes that couldn't be read, until they are (#8740)", async () => {
    server.readsFail = true;
    const page = await mount({ loads: false });
    expect(page.result.current.card.canAddTranscript).toBe(false);
    // Who else takes notes came with the read that failed.
    expect(page.result.current.card.noteTakersLine).toBeNull();
    server.readsFail = false;
    act(() => page.result.current.card.retryNotes());
    await settle(0);
    // The press shows: the box is back, held, until the notes answer.
    expect(page.result.current.card.notesError).toBeNull();
    await settle(10);
    expect(page.result.current.card.noteTakersLine).toBe("Only you");
    expect(page.result.current.card.notesError).toBeNull();
    expect(page.result.current.card.notes).toBe("Dues talk");
    type(page, "Dues talk, then crews");
    await settle(NOTES_SAVE_AFTER_MS + 10);
    expect(server.puts).toEqual(["Dues talk, then crews"]);
  });

  describe("saved on the member's other device since (#8747)", () => {
    it("puts both texts together, on the server and in the box", async () => {
      const page = await mount();
      server.saveElsewhere("Dues talk\n7:02 PM Vote on dues");
      type(page, "Dues talk, crews");
      await settle(NOTES_SAVE_AFTER_MS + 10);
      const both = "Dues talk, crews\n7:02 PM Vote on dues";
      expect(server.notes).toBe(both);
      expect(page.result.current.card.notes).toBe(both);
      expect(page.result.current.card.unsaved).toBe(false);
      expect(page.result.current.card.saveStatus).toBe("saved");
      // The box holding what was saved is not a reason to save again.
      await settle(NOTES_SAVE_AFTER_MS + 10);
      expect(server.puts).toEqual([both]);
      type(page, `${both}!`);
      await settle(NOTES_SAVE_AFTER_MS + 10);
      expect(server.notes).toBe(`${both}!`);
    });

    it("sends both when the member leaves before the save", async () => {
      const page = await mount();
      server.saveElsewhere("Dues talk\n7:02 PM Vote on dues");
      type(page, "Dues talk, crews");
      page.unmount();
      await settle(10);
      expect(server.notes).toBe("Dues talk, crews\n7:02 PM Vote on dues");
    });

    it("writes nothing twice when a save landed and its answer was lost", async () => {
      const page = await mount();
      server.loseAnswer = true;
      type(page, "Dues talk, crews");
      await settle(NOTES_SAVE_AFTER_MS + 10);
      expect(page.result.current.card.saveStatus).toBe("failed");
      type(page, "Dues talk, crews, vote");
      await settle(NOTES_SAVE_AFTER_MS + 10);
      expect(server.notes).toBe("Dues talk, crews, vote");
      expect(page.result.current.card.notes).toBe("Dues talk, crews, vote");
      expect(page.result.current.card.saveStatus).toBe("saved");
    });

    it("adds nothing twice when more was put under a save whose answer was lost", async () => {
      const page = await mount();
      server.loseAnswer = true;
      type(page, "Dues talk, crews");
      await settle(NOTES_SAVE_AFTER_MS + 10);
      server.saveElsewhere("Dues talk, crews\n7:02 PM Vote");
      type(page, "Dues talk, crews");
      await settle(NOTES_SAVE_AFTER_MS + 10);
      expect(server.notes).toBe("Dues talk, crews\n7:02 PM Vote");
    });

    it("keeps the other device's lines in a save that waited behind the one that met them", async () => {
      const page = await mount();
      server.saveElsewhere("Dues talk\n7:02 PM Vote on dues");
      slowly(500);
      type(page, "Dues talk, crews");
      await settle(NOTES_SAVE_AFTER_MS + 10);
      // The first save is still being put together with the other device's.
      type(page, "Dues talk, crews, more");
      await settle(NOTES_SAVE_AFTER_MS + 10);
      page.unmount();
      await settle(10_000);
      const both = "Dues talk, crews, more\n7:02 PM Vote on dues";
      expect(server.notes).toBe(both);
      expect(server.puts).toEqual(["Dues talk, crews\n7:02 PM Vote on dues", both]);
    });

    it("keeps both of this device's saves when the second was written before the first landed", async () => {
      const { result } = renderHook(() => useSaveMeetingNotes(), { wrapper });
      await act(async () => {
        // The card's box on leaving, then a note added to the recorder.
        const saves = ["Dues talk, crews", "Dues talk\n7:02 PM Vote"].map(
          (notes) =>
            result.current.mutateAsync({ id: "m1", notes, builtOn: ["Dues talk"] }),
        );
        await vi.advanceTimersByTimeAsync(10);
        await Promise.all(saves);
      });
      expect(server.notes).toBe("Dues talk, crews\n7:02 PM Vote");
    });

    it("adds each of the other device's lines once when it saves twice meanwhile", async () => {
      const page = await mount();
      server.saveElsewhere("Dues talk\nA");
      const { GET } = server;
      let reads = 0;
      vi.spyOn(server, "GET").mockImplementation(async (path) => {
        const answer = await GET(path);
        reads += path.endsWith("/notes") ? 1 : 0;
        if (reads === 1) server.saveElsewhere("Dues talk\nA\nB");
        return answer;
      });
      type(page, "Dues talk, crews");
      await settle(NOTES_SAVE_AFTER_MS + 10);
      expect(server.notes).toBe("Dues talk, crews\nA\nB");
    });

    it("never writes over them from a box the notes read didn't fill", async () => {
      // The draft read answers with the officer's own notes; the notes read fails.
      server.notesFail = true;
      const page = await mount();
      server.saveElsewhere("Dues talk\n7:02 PM Vote on dues");
      type(page, "Dues talk, crews");
      await settle(NOTES_SAVE_AFTER_MS + 10);
      expect(server.puts).toEqual([]);
      expect(page.result.current.card.saveStatus).toBe("failed");
      server.notesFail = false;
      type(page, "Dues talk, crews, more");
      await settle(NOTES_SAVE_AFTER_MS + 10);
      expect(server.notes).toBe(
        "Dues talk, crews, more\n7:02 PM Vote on dues",
      );
    });

    it("keeps the box and says so when the two are too long together", async () => {
      const page = await mount();
      server.saveElsewhere(`Dues talk\n${"b".repeat(MEETING_NOTES_MAX_LENGTH - 20)}`);
      type(page, `Dues talk, ${"a".repeat(40)}`);
      await settle(NOTES_SAVE_AFTER_MS + 10);
      expect(server.puts).toEqual([]);
      expect(page.result.current.card.saveStatus).toBe("failed");
      expect(page.result.current.card.notes).toContain("a".repeat(40));
      expect(page.result.current.card.notes).toContain("bbbb");
    });
  });

  it("keeps a transcript the head menu sent when the member types after it", async () => {
    const page = await mount();
    expect(page.result.current.card.notes).toBe("Dues talk");
    await upload(page);
    expect(server.notes).toBe("Dues talk\n\nTess: Call to order");
    // The next keystroke, on whatever the box holds.
    type(page, `${page.result.current.card.notes}!`);
    await settle(NOTES_SAVE_AFTER_MS + 10);
    expect(server.notes).toContain("Tess: Call to order");
  });

  it("takes a transcript sent again after the member deleted it from the box", async () => {
    const page = await mount();
    await upload(page);
    type(page, "Dues talk");
    await settle(NOTES_SAVE_AFTER_MS + 10);
    expect(server.notes).toBe("Dues talk");
    await upload(page);
    expect(page.result.current.card.notes).toBe(
      "Dues talk\n\nTess: Call to order",
    );
  });

  it("shows the transcript in a box nobody is typing in, and saves nothing for it", async () => {
    const page = await mount();
    await upload(page);
    expect(page.result.current.card.notes).toBe(
      "Dues talk\n\nTess: Call to order",
    );
    expect(page.result.current.card.unsaved).toBe(false);
    await settle(NOTES_SAVE_AFTER_MS + 10);
    expect(server.puts).toHaveLength(1);
  });

  it("keeps words typed but not yet saved, with the transcript under them", async () => {
    const page = await mount();
    type(page, "Dues talk, then crews");
    await upload(page);
    const both = "Dues talk, then crews\n\nTess: Call to order";
    expect(page.result.current.card.notes).toBe(both);
    await settle(NOTES_SAVE_AFTER_MS + 10);
    expect(server.notes).toBe(both);
    expect(page.result.current.card.unsaved).toBe(false);
  });

  /** The server takes `ms` to answer: reads as they were asked, saves as they land. */
  const slowly = (ms: number) => {
    const { GET, PUT } = server;
    const wait = () => new Promise((resolve) => setTimeout(resolve, ms));
    vi.spyOn(server, "GET").mockImplementation(async (path) => {
      const answer = await GET(path);
      await wait();
      return answer;
    });
    vi.spyOn(server, "PUT").mockImplementation(async (path, init) => {
      await wait();
      return PUT(path, init);
    });
  };

  it.each([0, 60, 120, 180, 240, 300])(
    "keeps both when the card's save meets the menu's upload %i ms in",
    async (into) => {
      server.reset("");
      const page = await mount();
      slowly(100);
      type(page, "Dues talk");
      await settle(NOTES_SAVE_AFTER_MS - into);
      let sent: Promise<unknown>;
      act(() => {
        sent = page.result.current.menu.send({
          meetingId: "m1",
          eventStart: "2026-12-15T23:00:00Z",
          transcript: "Tess: Call to order",
        });
      });
      await settle(4000);
      await sent!;
      expect(server.notes).toBe("Dues talk\n\nTess: Call to order");
      expect(page.result.current.card.notes).toBe(server.notes);
      expect(page.result.current.card.unsaved).toBe(false);
    },
  );

  it("saves one at a time, so a slow save never lands over a newer one", async () => {
    const page = await mount();
    const { PUT } = server;
    let first = true;
    vi.spyOn(server, "PUT").mockImplementation(async (path, init) => {
      const ms = first ? 12_000 : 10;
      first = false;
      await new Promise((resolve) => setTimeout(resolve, ms));
      return PUT(path, init);
    });
    let text = "Dues talk";
    for (let n = 0; n < 10; n++) {
      text += ` w${n}`;
      type(page, text);
      await settle(NOTES_SAVE_AFTER_MS + 10);
    }
    await settle(15_000);
    expect(server.notes).toBe(text);
    expect(page.result.current.card.notes).toBe(text);
  });

  it("leaves the box alone when its own saves come back while typing goes on", async () => {
    const page = await mount();
    type(page, "Dues talk, th");
    await settle(NOTES_SAVE_AFTER_MS);
    type(page, "Dues talk, then crews ");
    await settle(10);
    expect(page.result.current.card.notes).toBe("Dues talk, then crews ");
    await settle(NOTES_SAVE_AFTER_MS + 10);
    expect(page.result.current.card.notes).toBe("Dues talk, then crews ");
    expect(server.puts).toEqual(["Dues talk, th", "Dues talk, then crews"]);
  });

  /** The member's other device saved, and this one reads the notes again. */
  const elsewhere = async (notes: string) => {
    server.notes = notes;
    await act(() => queryClient.invalidateQueries());
    await settle(10);
  };

  it.each([
    ["a correction", ["Dues talk"], "Dues vote"],
    [
      "a correction to the last line",
      ["Dues", "Dues\nCrews at 5"],
      "Dues\nCrews at 6",
    ],
    ["a deletion, back to an earlier text", ["Dues", "Dues\nCrews"], "Dues"],
    ["everything cleared", ["Dues"], ""],
  ])(
    "takes %s made on the member's other device, and saves nothing for it",
    async (_what, typed, theirs) => {
      server.reset("");
      const page = await mount();
      for (const text of typed) {
        type(page, text);
        await settle(NOTES_SAVE_AFTER_MS + 10);
      }
      await elsewhere(theirs);
      expect(page.result.current.card.notes).toBe(theirs);
      await settle(NOTES_SAVE_AFTER_MS + 10);
      expect(server.puts).toEqual(typed);
      expect(server.notes).toBe(theirs);
    },
  );

  it("knows its own notes with the blank start the draft leaves off", async () => {
    server.reset("");
    const page = await mount();
    type(page, "  Dues talk");
    await settle(NOTES_SAVE_AFTER_MS + 10);
    await elsewhere("Dues talk");
    expect(page.result.current.card.notes).toBe("Dues talk");
  });

  it("says so when the two are too long together to be saved", async () => {
    const page = await mount();
    type(page, "Dues talk, then crews");
    await elsewhere("a".repeat(MEETING_NOTES_MAX_LENGTH));
    expect(page.result.current.card.notes).toContain("Dues talk, then crews");
    expect(page.result.current.card.saveStatus).toBe("failed");
    expect(page.result.current.card.unsaved).toBe(true);
    // Leaving sends nothing over what was written elsewhere.
    page.unmount();
    await settle(10);
    expect(server.puts).toEqual([]);
  });

  it("sends both when the member leaves before the two are saved", async () => {
    const page = await mount();
    type(page, "Dues talk, then crews");
    await upload(page);
    page.unmount();
    await settle(10);
    expect(server.notes).toBe("Dues talk, then crews\n\nTess: Call to order");
  });
});

describe("mergeNotes", () => {
  it("puts what was added elsewhere under the box", () => {
    expect(mergeNotes("Dues. Crews", "Dues\n7:02 PM Vote", ["Dues"])).toBe(
      "Dues. Crews\n7:02 PM Vote",
    );
  });

  it("keeps both whole when the other text was built on neither", () => {
    expect(mergeNotes("Dues talks", "Dues vote", ["Dues talk", "Dues"])).toBe(
      "Dues talks\n\nDues vote",
    );
  });

  it("puts what only the box added under the other text", () => {
    expect(mergeNotes("Dues\n7:02 PM Vote", "Dues, crews", ["Dues"])).toBe(
      "Dues, crews\n7:02 PM Vote",
    );
  });

  it("keeps only the addition under a box the member emptied", () => {
    expect(mergeNotes("", "Dues\n\nTess: Hi", ["Dues"])).toBe("Tess: Hi");
  });
});
