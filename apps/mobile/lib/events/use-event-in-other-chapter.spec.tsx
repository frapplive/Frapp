/** @vitest-environment jsdom */
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `useEventInOtherChapter` (#4767): which chapters it asks, and when the
 * screen may say anything.
 */

const hooks = vi.hoisted(() => ({
  active: "chapter-a" as string | null,
  memberships: [] as Array<{
    kind?: string;
    chapter: { id: string; name: string; kind?: string };
  }>,
  GET: null as null | ReturnType<typeof vi.fn>,
}));

vi.mock("@repo/hooks", async () => {
  const { useQuery } = await import("@tanstack/react-query");
  return {
    useActiveChapterId: () => hooks.active,
    useFrappClient: () => ({ GET: hooks.GET }),
    useListChapters: (options?: { enabled?: boolean }) =>
      useQuery({
        queryKey: ["chapters", "accessible"],
        queryFn: async () => hooks.memberships,
        enabled: options?.enabled ?? true,
      }),
  };
});

import { useEventInOtherChapter } from "./event-other-chapter";

type Result = ReturnType<typeof useEventInOtherChapter>;

function renderHook(enabled: boolean) {
  const result: { current: Result | null } = { current: null };
  function Probe() {
    result.current = useEventInOtherChapter("event-1", enabled);
    return null;
  }
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
  });
  return { result, tree };
}

async function settle() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

beforeEach(() => {
  hooks.active = "chapter-a";
  hooks.memberships = [];
  hooks.GET = vi.fn(
    async (_path: string, init: { headers: Record<string, string> }) =>
      init.headers["x-chapter-id"] === "chapter-b"
        ? { data: {}, error: undefined }
        : { data: undefined, error: { status: 404 } },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useEventInOtherChapter (#4767)", () => {
  it("asks only the member's other chapters, never the active one or a council", async () => {
    hooks.memberships = [
      { chapter: { id: "chapter-a", name: "Alpha" } },
      { kind: "council", chapter: { id: "council-c", name: "Council" } },
      { chapter: { id: "chapter-b", name: "Beta" } },
    ];
    const { result, tree } = renderHook(true);
    await settle();

    expect(result.current?.chapter).toEqual({ id: "chapter-b", name: "Beta" });
    expect(result.current?.pending).toBe(false);
    expect(
      hooks.GET?.mock.calls.map(([, init]) => init.headers["x-chapter-id"]),
    ).toEqual(["chapter-b"]);
    act(() => tree.unmount());
  });

  it("settles with nothing for a member with one chapter, so the screen can say so", async () => {
    hooks.memberships = [{ chapter: { id: "chapter-a", name: "Alpha" } }];
    const { result, tree } = renderHook(true);
    await settle();

    expect(result.current?.pending).toBe(false);
    expect(result.current?.failed).toBe(false);
    expect(result.current?.chapter).toBeNull();
    expect(hooks.GET).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it("asks nothing until the event's read has failed", async () => {
    hooks.memberships = [{ chapter: { id: "chapter-b", name: "Beta" } }];
    const { result, tree } = renderHook(false);
    await settle();

    expect(result.current?.pending).toBe(false);
    expect(hooks.GET).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });
});
