import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SHARED_CONVERSATIONS_KEY } from "@repo/validation";
import { KeptShellContextProvider, keptShellFrom } from "./kept-shell";
import { sharedListFixture } from "./shared-conversation-fixtures";
import { useSettingsPages } from "./use-settings-pages";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

/**
 * A grants read that gave up leaves `ready` false for good, so the hook says
 * so with `failed` and hands the screen a `retry` (#7838).
 */
describe("useSettingsPages when the grants read fails", () => {
  const draw = (permissions: () => { data?: unknown; error?: unknown }) => {
    const GET = vi.fn(async (path: string) => {
      if (path === "/v1/users/me/permissions") return permissions();
      if (path === "/v1/ai/consent")
        return { data: undefined, error: { status: 500 } };
      return { data: {}, error: undefined };
    });
    const hook = renderHook(() => useSettingsPages("phone"), {
      wrapper: createHookWrapper({
        client: { GET },
        chapterId: "chapter-1",
        displayName: "SettingsPagesWrapper",
      }),
    });
    return { ...hook, GET };
  };

  it("reports the failure, and a retry that reads the grants again", async () => {
    let fail = true;
    const { result, GET } = draw(() =>
      fail
        ? { data: undefined, error: { status: 503 } }
        : { data: { permissions: ["members:view"] }, error: undefined },
    );
    await waitFor(() => expect(result.current.failed).toBeDefined());
    expect(result.current.ready).toBe(false);

    fail = false;
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.failed).toBeUndefined();
    // The AI read failed too, so the retry asked it again.
    expect(
      GET.mock.calls.filter(([path]) => path === "/v1/ai/consent").length,
    ).toBeGreaterThan(1);
  });

  // A query with no data clears its error as it fetches again, so the hook
  // keeps it: the card stays up with its button dimmed, not a skeleton.
  it("keeps the failure through the retry, saying it is retrying", async () => {
    let answer: ((value: { data: unknown; error: unknown }) => void) | null =
      null;
    let fail = true;
    const { result } = draw(() =>
      fail
        ? { data: undefined, error: { status: 503 } }
        : (new Promise((resolve) => {
            answer = resolve;
          }) as never),
    );
    await waitFor(() => expect(result.current.failed).toBeDefined());
    expect(result.current.retrying).toBe(false);

    fail = false;
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.retrying).toBe(true));
    expect(result.current.failed).toBeDefined();

    await act(async () =>
      answer!({ data: { permissions: ["members:view"] }, error: undefined }),
    );
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.failed).toBeUndefined();
    expect(result.current.retrying).toBe(false);
  });

  it("stays quiet when a refetch fails over cached grants", async () => {
    let fail = false;
    const { result, GET } = draw(() =>
      fail
        ? { data: undefined, error: { status: 503 } }
        : { data: { permissions: ["members:view"] }, error: undefined },
    );
    const reads = () =>
      GET.mock.calls.filter(([path]) => path === "/v1/users/me/permissions")
        .length;
    await waitFor(() => expect(result.current.ready).toBe(true));
    fail = true;
    await act(async () => result.current.retry());
    await waitFor(() => expect(reads()).toBe(2));
    await act(async () => new Promise((done) => setTimeout(done, 20)));
    expect(result.current.failed).toBeUndefined();
    expect(result.current.ready).toBe(true);
  });

  it("says nothing failed while the grants are read", async () => {
    const { result } = draw(() => ({
      data: { permissions: ["members:view"] },
      error: undefined,
    }));
    expect(result.current.failed).toBeUndefined();
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.failed).toBeUndefined();
  });
});

/** What a list of Settings draws while the server's answers are out (#9423). */
describe("useSettingsPages while an answer is out", () => {
  type Answer = { data?: unknown; error?: unknown };
  const KEPT = keptShellFrom(
    (part) =>
      ({
        permissions: ["*"],
        chapter: { name: "Kept", enabled_modules: { events: false } },
      })[part as string],
    null,
  );
  const draw = (
    answers: Record<string, Promise<Answer> | Answer>,
    kept = KEPT,
    platform: "web" | "phone" = "web",
  ) => {
    const Client = createHookWrapper({
      client: {
        GET: async (path: string) => answers[path] ?? new Promise(() => {}),
      },
      chapterId: "chapter-1",
      displayName: "SettingsListWrapper",
    });
    return renderHook(() => useSettingsPages(platform), {
      wrapper: ({ children }) => (
        <KeptShellContextProvider value={kept}>
          <Client>{children}</Client>
        </KeptShellContextProvider>
      ),
    }).result;
  };
  const ids = (list: { pages: { id: string }[] }) =>
    list.pages.map(({ id }) => id);

  it("lists by the kept grants, decides by the live ones, then follows them", async () => {
    let answer!: (value: Answer) => void;
    const result = draw({
      "/v1/chapters/current": { data: { enabled_modules: {} } },
      "/v1/users/me/permissions": new Promise((resolve) => {
        answer = resolve;
      }),
    });
    expect(ids(result.current.list)).toContain("roles");
    // What acts never hears a kept answer.
    expect(ids(result.current)).not.toContain("roles");
    expect(result.current.context.permissions).toBeUndefined();
    expect(result.current.ready).toBe(false);

    await act(async () => answer({ data: { permissions: ["members:view"] } }));
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(ids(result.current.list)).not.toContain("roles");
  });

  it("offers the switch to be found in search once the list says so, asking for no list", async () => {
    const queryClient = createTestQueryClient();
    const asked: string[] = [];
    const { result } = renderHook(() => useSettingsPages("web"), {
      wrapper: createHookWrapper({
        client: {
          GET: async (path: string) => {
            asked.push(path);
            return { data: {} };
          },
        },
        queryClient,
        chapterId: "chapter-1",
      }),
    });
    await waitFor(() => expect(asked).toContain("/v1/users/me/permissions"));
    expect(result.current.context.findable).toBe(false);
    act(() =>
      queryClient.setQueryData(
        SHARED_CONVERSATIONS_KEY,
        sharedListFixture([], {
          findable: { on: false, schools: ["Westfield"], officer: false },
        }),
      ),
    );
    await waitFor(() => {
      expect(result.current.context.findable).toBe(true);
      expect(result.current.list.context.findable).toBe(true);
    });
    expect(asked).not.toContain("/v1/shared-conversations");
  });

  it("is ready without the AI answer, and lists its page until told there is none", async () => {
    let answer!: (value: Answer) => void;
    const result = draw({
      "/v1/users/me/permissions": { data: { permissions: ["members:view"] } },
      "/v1/chapters/current": { data: {} },
      "/v1/ai/consent": new Promise((resolve) => {
        answer = resolve;
      }),
    });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(ids(result.current)).toContain("intelligence");

    await act(async () =>
      answer({ error: { status: 404, code: "ai.not_available" } }),
    );
    await waitFor(() =>
      expect(ids(result.current)).not.toContain("intelligence"),
    );
  });

  // A row taken out or put in would move the ones under it as they are
  // pressed: Account opened in place of Frapp Intelligence.
  it("draws no row the AI answer could move, on a device that never heard it", async () => {
    let answer!: (value: Answer) => void;
    const result = draw({
      "/v1/users/me/permissions": { data: { permissions: ["*"] } },
      "/v1/chapters/current": { data: {} },
      "/v1/ai/consent": new Promise((resolve) => {
        answer = resolve;
      }),
    });
    await waitFor(() => expect(result.current.ready).toBe(true));
    const early = result.current.list.still.map(({ id }) => id);
    expect(early).toContain("notifications");
    expect(early).not.toContain("intelligence");
    expect(early).not.toContain("account");

    await act(async () =>
      answer({ error: { status: 404, code: "ai.not_available" } }),
    );
    await waitFor(() =>
      expect(ids({ pages: result.current.list.still })).toContain("account"),
    );
    const all = result.current.list.still.map(({ id }) => id);
    expect(all.slice(0, early.length)).toEqual(early);
    expect(all).not.toContain("intelligence");
  });

  // Its Chapter settings is a screen of its own, which no personal row moves.
  it("stops each of the phone's lists by itself", async () => {
    const result = draw(
      {
        "/v1/users/me/permissions": { data: { permissions: ["*"] } },
        "/v1/chapters/current": { data: {} },
      },
      KEPT,
      "phone",
    );
    await waitFor(() => expect(result.current.ready).toBe(true));
    const early = result.current.list.still.map(({ id }) => id);
    expect(early).not.toContain("account");
    expect(early).toEqual(
      expect.arrayContaining(["chapter-profile", "semester", "roles"]),
    );
    expect(early).not.toContain("chapter-intelligence");
    expect(early).not.toContain("reports");
  });

  it("lists the AI pages by what this device last heard", () => {
    const heard = (ai: boolean) =>
      draw({}, { ...KEPT, ai }).current.list.still.map(({ id }) => id);
    expect(heard(true)).toContain("intelligence");
    expect(heard(true)).toContain("account");
    expect(heard(false)).not.toContain("intelligence");
    expect(heard(false)).toContain("account");
  });

  // A page that says the read failed, with Try again, not "your role can't".
  it("keeps the AI page listed when the read fails", async () => {
    const result = draw({
      "/v1/users/me/permissions": { data: { permissions: ["members:view"] } },
      "/v1/chapters/current": { data: {} },
      "/v1/ai/consent": { error: { status: 500 } },
    });
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => new Promise((done) => setTimeout(done, 20)));
    expect(ids(result.current)).toContain("intelligence");
  });

  // Without the modules a module's page is missing, so it would be called
  // someone else's, and the phone would send its officer to another.
  it("isn't ready until the chapter's modules are known", async () => {
    let answer!: (value: Answer) => void;
    const result = draw({
      "/v1/users/me/permissions": {
        data: { permissions: ["members:view", "events:update"] },
      },
      "/v1/chapters/current": new Promise((resolve) => {
        answer = resolve;
      }),
    });
    await waitFor(() =>
      expect(result.current.context.permissions).toBeDefined(),
    );
    expect(result.current.ready).toBe(false);
    await act(async () =>
      answer({ data: { enabled_modules: { events: true } } }),
    );
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(ids(result.current)).toContain("calendar");
  });
});
