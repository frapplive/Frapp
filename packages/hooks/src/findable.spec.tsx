import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SHARED_CONVERSATIONS_KEY } from "@repo/validation";
import { createFrappClient } from "@repo/api-sdk";
import { useFindable } from "./findable";
import { OTHER_CHAPTERS_KEY } from "./other-chapters";
import {
  outsidePersonFixture,
  sharedListFixture,
} from "./shared-conversation-fixtures";
import { useFindableOffered } from "./shared-conversations";
import type { SharedConversations } from "./shared-conversations-cache";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

/** The switch that lets people at other chapters find someone (between-chapters.md). */

type Setting = SharedConversations["findable"];
type Answer = { data?: { findable: Setting }; status?: number };

const OFF = { on: false, schools: ["Westfield"], officer: false };
const ON = { ...OFF, on: true };

const api = {
  /** What the server holds, which a save changes. */
  findable: OFF as Setting,
  chapterId: "chapter-1",
  kind: "chapter",
  list: async (): Promise<SharedConversations | null> => listOf(api.findable),
  save: async (on: boolean): Promise<Answer> => {
    api.findable = { ...OFF, on };
    return { data: { findable: api.findable } };
  },
};
const initial = { ...api };
const listOf = (findable: Setting) =>
  sharedListFixture([], { findable, finds_people: findable?.on === true });
const answered = ({
  data,
  status = 200,
}: {
  data?: unknown;
  status?: number;
}) => ({
  data,
  ...(status >= 400 ? { error: { statusCode: status } } : {}),
  response: new Response(null, { status }),
});
const GET = vi.fn(async (path: string) => {
  if (path === "/v1/chapters/current") {
    return answered({ data: { id: api.chapterId, kind: api.kind } });
  }
  if (path !== "/v1/shared-conversations") return answered({ data: [] });
  const data = await api.list();
  return answered(data ? { data } : { status: 500 });
});
const PUT = vi.fn(async (_path: string, { body }: { body: { on: boolean } }) =>
  answered(await api.save(body.on)),
);
/** The app's toast. */
const tell = vi.fn();
const useSwitch = () => useFindable(tell);
/** The switch in what the section draws, `null` for none. */
const switchIn = (drawn: ReturnType<typeof useFindable>) =>
  drawn && "setting" in drawn ? drawn : null;

function render<Result>(read: () => Result) {
  const queryClient = createTestQueryClient();
  // The list between chapters waits for the chapter's own.
  queryClient.setQueryData(["channels"], []);
  const wrapper = createHookWrapper({
    client: { GET, PUT },
    queryClient,
    chapterId: () => api.chapterId,
    userId: "me",
  });
  return { queryClient, wrapper, ...renderHook(read, { wrapper }) };
}
/** The switch, once the list has brought it. */
async function open() {
  const view = render(useSwitch);
  const drawn = () => switchIn(view.result.current);
  await waitFor(() => expect(drawn()).not.toBeNull());
  return { ...view, setting: () => drawn()!.setting };
}
/** Something that answers when the spec says. */
function later<Value>() {
  let answer!: (value: Value) => void;
  const promise = new Promise<Value>((resolve) => (answer = resolve));
  return { promise, answer };
}

beforeEach(() => {
  Object.assign(api, initial);
  GET.mockClear();
  PUT.mockClear();
  tell.mockClear();
});

describe("the switch to be found", () => {
  it("is nothing while it isn't offered, or is being read", async () => {
    api.findable = null;
    const { result } = render(useSwitch);
    expect(result.current).toBeNull();
    await waitFor(() =>
      expect(GET).toHaveBeenCalledWith(
        "/v1/shared-conversations",
        expect.anything(),
      ),
    );
    await act(async () => undefined);
    expect(result.current).toBeNull();
  });

  it("is nothing to an API from before it", async () => {
    api.findable = undefined as never;
    const { result, queryClient } = render(useSwitch);
    await waitFor(() =>
      expect(queryClient.getQueryData(SHARED_CONVERSATIONS_KEY)).toBeDefined(),
    );
    expect(result.current).toBeNull();
  });

  it("says who sees what, and what an officer's job does already", async () => {
    api.findable = { ...OFF, officer: true };
    const officer = await open();
    expect(officer.result.current).toMatchObject({
      copy: {
        label: "Let people at Westfield find me",
        description: "They see your name, photo, class, role and bio.",
      },
      note: "Officers can already find you.",
      setting: { enabled: false, ready: true, pending: false },
    });
    api.findable = { on: true, schools: [], officer: false };
    const nobody = await open();
    expect(nobody.result.current).toMatchObject({
      copy: {
        label: "Let people at other chapters find me",
        description: "Nobody can find you right now.",
      },
      note: null,
      setting: { enabled: true },
    });
  });

  it("is drawn as pressed while it saves, whatever the list says meanwhile", async () => {
    const saved = later<Answer>();
    api.save = () => saved.promise;
    const { queryClient, setting, wrapper } = await open();
    act(() => setting().setEnabled(true));
    await waitFor(() =>
      expect(setting()).toMatchObject({ enabled: true, pending: true }),
    );
    // A new message reads the list again before the save has landed.
    await act(() =>
      queryClient.invalidateQueries({ queryKey: SHARED_CONVERSATIONS_KEY }),
    );
    expect(setting()).toMatchObject({ enabled: true, pending: true });
    // So does Settings left and opened again.
    const again = renderHook(useSwitch, { wrapper }).result;
    expect(switchIn(again.current)?.setting).toMatchObject({
      enabled: true,
      pending: true,
    });
    api.findable = ON;
    await act(async () => saved.answer({ data: { findable: ON } }));
    await waitFor(() =>
      expect(setting()).toMatchObject({ enabled: true, pending: false }),
    );
    expect(PUT).toHaveBeenCalledExactlyOnceWith("/v1/other-chapters/me", {
      body: { on: true },
      headers: { "x-chapter-id": "chapter-1" },
    });
  });

  it("isn't put back by a read of the list that was already out", async () => {
    const { queryClient, setting } = await open();
    const old = later<SharedConversations | null>();
    api.list = () => old.promise;
    void queryClient.invalidateQueries({ queryKey: SHARED_CONVERSATIONS_KEY });
    act(() => setting().setEnabled(true));
    await waitFor(() =>
      expect(setting()).toMatchObject({ enabled: true, pending: false }),
    );
    api.list = initial.list;
    await act(async () => old.answer(listOf(OFF)));
    expect(setting().enabled).toBe(true);
  });

  it("stays, off, where someone it isn't offered to turned it off, until they leave", async () => {
    api.findable = { on: true, schools: [], officer: false };
    const { setting, result, wrapper, unmount } = await open();
    api.save = async (on) => {
      if (on) return { status: 404 };
      api.findable = null;
      return { data: { findable: null } };
    };
    act(() => setting().setEnabled(false));
    await waitFor(() =>
      expect(setting()).toMatchObject({ enabled: false, pending: false }),
    );
    expect(switchIn(result.current)?.copy.description).toBe(
      "Nobody can find you right now.",
    );

    act(() => setting().setEnabled(true));
    await waitFor(() =>
      expect(tell).toHaveBeenCalledExactlyOnceWith(
        "Couldn't change who can find you. You can't be found right now.",
        "failed",
      ),
    );
    await waitFor(() =>
      expect(setting()).toMatchObject({ enabled: false, pending: false }),
    );

    unmount();
    expect(renderHook(useSwitch, { wrapper }).result.current).toBeNull();
  });

  it("goes back when a save fails, and says so once for each", async () => {
    const { setting } = await open();
    api.save = async () => ({ status: 500 });
    for (const times of [1, 2]) {
      act(() => setting().setEnabled(true));
      await waitFor(() => expect(tell).toHaveBeenCalledTimes(times));
      await waitFor(() =>
        expect(setting()).toMatchObject({ enabled: false, pending: false }),
      );
    }
    expect(tell).toHaveBeenLastCalledWith(
      "Couldn't change who can find you.",
      "failed",
    );
  });

  it("says a save that failed once the page is left, and once", async () => {
    const saved = later<Answer>();
    api.save = () => saved.promise;
    const { setting, unmount, wrapper } = await open();
    act(() => setting().setEnabled(true));
    await waitFor(() => expect(PUT).toHaveBeenCalled());
    unmount();
    await act(async () => saved.answer({ status: 500 }));
    await waitFor(() => expect(tell).toHaveBeenCalledOnce());
    // Settings opened again says nothing of it.
    renderHook(useSwitch, { wrapper });
    await act(async () => undefined);
    expect(tell).toHaveBeenCalledOnce();
  });

  it("says that it couldn't be read, until it is", async () => {
    api.list = async () => null;
    const { result } = render(useSwitch);
    const failed = () => {
      const drawn = result.current;
      return drawn && "failed" in drawn ? drawn.failed : null;
    };
    expect(result.current).toBeNull();
    await waitFor(() =>
      expect(failed()).toMatchObject({
        title: "Couldn't load who can find you",
        retrying: false,
      }),
    );
    const { error } = failed()!;
    const again = later<SharedConversations | null>();
    api.list = () => again.promise;
    act(() => failed()!.retry());
    await waitFor(() =>
      expect(failed()).toMatchObject({ retrying: true, error }),
    );
    await act(async () => again.answer(listOf(ON)));
    await waitFor(() =>
      expect(switchIn(result.current)?.setting.enabled).toBe(true),
    );
  });

  it("says nothing of it in a council", async () => {
    api.kind = "council";
    api.list = async () => null;
    const { result, queryClient } = render(useSwitch);
    await waitFor(() =>
      expect(queryClient.getQueryState(SHARED_CONVERSATIONS_KEY)?.status).toBe(
        "error",
      ),
    );
    await act(async () => undefined);
    expect(result.current).toBeNull();
  });

  it("drops who was found before, and reads the list again", async () => {
    const { queryClient, setting } = await open();
    const card = [...OTHER_CHAPTERS_KEY, "chapter-1", "person", "delta", "kai"];
    const elsewhere = [...OTHER_CHAPTERS_KEY, "chapter-2", "list"];
    queryClient.setQueryData(card, outsidePersonFixture());
    queryClient.setQueryData(elsewhere, {});
    const lists = () =>
      GET.mock.calls.filter(([path]) => path === "/v1/shared-conversations")
        .length;
    const before = lists();
    act(() => setting().setEnabled(true));
    await waitFor(() => expect(lists()).toBe(before + 1));
    expect(queryClient.getQueryData(card)).toBeUndefined();
    expect(queryClient.getQueryData(elsewhere)).toBeDefined();
  });

  it("never writes to the list of a chapter opened while it saved", async () => {
    const saved = later<Answer>();
    api.save = () => saved.promise;
    const { queryClient, setting, result, rerender } = await open();
    act(() => setting().setEnabled(true));
    await waitFor(() => expect(setting().pending).toBe(true));

    // As both apps change chapter: the id, then everything read is dropped.
    api.chapterId = "chapter-2";
    rerender();
    expect(setting()).toMatchObject({ enabled: false, pending: false });
    queryClient.clear();
    const theirs = { ...OFF, schools: ["Northgate"] };
    queryClient.setQueryData(["channels"], []);
    queryClient.setQueryData(SHARED_CONVERSATIONS_KEY, listOf(theirs));
    // Whatever is written now stays: nothing reads the list again after it.
    api.list = () => new Promise(() => undefined);
    rerender();
    await act(async () => saved.answer({ data: { findable: ON } }));
    expect(
      queryClient.getQueryData<SharedConversations>(SHARED_CONVERSATIONS_KEY)
        ?.findable,
    ).toEqual(theirs);
    expect(switchIn(result.current)?.setting).toMatchObject({
      enabled: false,
      pending: false,
    });
  });

  it("is tried again in the chapter it was pressed in", async () => {
    const chapters: (string | null)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) => {
        chapters.push(request.headers.get("x-chapter-id"));
        return chapters.length === 1
          ? new Response("", { status: 503 })
          : Response.json({ findable: ON });
      }),
    );
    // One client for each chapter, as web has.
    const clients = Object.fromEntries(
      ["chapter-1", "chapter-2"].map((id) => {
        const { PUT: put } = createFrappClient({
          baseUrl: "http://x.test",
          getChapterId: () => id,
        });
        return [id, { GET, PUT: put }];
      }),
    );
    const queryClient = createTestQueryClient();
    queryClient.setDefaultOptions({ mutations: { retry: 1, retryDelay: 50 } });
    queryClient.setQueryData(["channels"], []);
    const { result, rerender } = renderHook(useSwitch, {
      wrapper: ({ children }) =>
        createHookWrapper({
          client: clients[api.chapterId],
          queryClient,
          chapterId: api.chapterId,
          userId: "me",
        })({ children }),
    });
    await waitFor(() => expect(switchIn(result.current)).not.toBeNull());
    act(() => switchIn(result.current)!.setting.setEnabled(true));
    await waitFor(() => expect(chapters).toHaveLength(1));
    // Another tab changed chapter, which moves this one in place.
    api.chapterId = "chapter-2";
    rerender();
    await waitFor(() => expect(chapters).toHaveLength(2));
    expect(chapters).toEqual(["chapter-1", "chapter-1"]);
    vi.unstubAllGlobals();
  });
});

describe("whether Settings lists it", () => {
  it("hears it from the list, and never asks for the list", async () => {
    const { result, queryClient } = render(useFindableOffered);
    await act(async () => undefined);
    expect(result.current).toBe(false);
    expect(GET).not.toHaveBeenCalled();
    const set = (findable: Setting) =>
      act(async () => {
        queryClient.setQueryData(SHARED_CONVERSATIONS_KEY, listOf(findable));
        await new Promise((told) => setTimeout(told));
      });
    await set(OFF);
    expect(result.current).toBe(true);
    await set(null);
    expect(result.current).toBe(false);
  });

  it("draws again only when that changes", async () => {
    let draws = 0;
    const { queryClient } = render(() => {
      draws += 1;
      return useFindableOffered();
    });
    const set = (list: SharedConversations) =>
      act(async () => {
        queryClient.setQueryData(SHARED_CONVERSATIONS_KEY, list);
        await new Promise((told) => setTimeout(told));
      });
    await set(listOf(OFF));
    const known = draws;
    await set({ ...listOf(ON), stopped: null, finder: "open" });
    expect(draws).toBe(known);
  });
});
