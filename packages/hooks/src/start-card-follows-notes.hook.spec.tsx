import { createElement, type ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
vi.mock("./chapter-gates", () => ({ useMeetingsOn: () => true }));
vi.mock("./use-user", () => ({
  useViewerUserId: () => "me",
  usePermissionList: () => ["meetings:record"],
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({ nameFor: () => null }),
}));

import { useSendMeetingTranscript } from "./meeting-transcript";
import { useMinutesStartCard } from "./minutes-not-yet";
import { mergeNotes, NOTES_SAVE_AFTER_MS } from "./notes-autosave";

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
  afterEach(() => vi.useRealTimers());

  const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

  async function mount() {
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

  it("keeps both when the card's save lands between the menu's read and its save", async () => {
    server.notes = "";
    const page = await mount();
    type(page, "Dues talk");
    await settle(NOTES_SAVE_AFTER_MS + 10);
    // The menu read the notes before that save, so its text lacks the words.
    server.notes = "Tess: Call to order";
    await act(() => queryClient.invalidateQueries());
    await settle(10);
    await settle(NOTES_SAVE_AFTER_MS + 10);
    expect(server.notes).toBe("Dues talk\n\nTess: Call to order");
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

  it("takes notes rewritten on the member's other device, once they are read", async () => {
    const page = await mount();
    server.notes = "Dues vote passed";
    await act(() => queryClient.invalidateQueries());
    await settle(10);
    expect(page.result.current.card.notes).toBe("Dues vote passed");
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

  it("keeps only the addition under a box the member emptied", () => {
    expect(mergeNotes("", "Dues\n\nTess: Hi", ["Dues"])).toBe("Tess: Hi");
  });
});
