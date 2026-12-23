/** @vitest-environment jsdom */
/**
 * What is started ahead is only ever the member's own to open (#7607): a link
 * in a message can point at a place they don't have.
 */
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWarmPlace, useWarmRecord } from "./place-reads";
import { createHookWrapper } from "./test-utils";

const state = vi.hoisted(() => ({
  chapter: undefined as
    { enabled_modules: Record<string, boolean>; kind: string } | undefined,
  permissions: undefined as string[] | undefined,
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: state.chapter }),
}));
vi.mock("./chapter-gates", () => ({ useMeetingsOn: () => false }));
vi.mock("./use-user", async (original) => ({
  ...(await original<typeof import("./use-user")>()),
  useMyPermissions: () => ({
    data: state.permissions && { permissions: state.permissions },
  }),
}));

const GET = vi.fn(async (path: string) => ({ data: [], path }));
const warm = () =>
  renderHook(() => ({ place: useWarmPlace(), record: useWarmRecord() }), {
    wrapper: createHookWrapper({ client: { GET }, chapterId: "c1" }),
  }).result.current;
const paths = () => GET.mock.calls.map(([path]) => path);

beforeEach(() => {
  GET.mockClear();
  state.chapter = {
    kind: "fraternity",
    enabled_modules: { events: true, rush: true, documents: true },
  };
  state.permissions = ["members:view"];
});

describe("starting reads ahead", () => {
  it("starts a place the member has", async () => {
    warm().place("photos");
    await waitFor(() => expect(paths()).toHaveLength(1));
  });

  it("starts nothing for a place they don't", async () => {
    // `members:view` without `rush:view`.
    warm().place("recruitment");
    state.chapter!.enabled_modules = { events: false };
    const { place, record } = warm();
    place("calendar");
    record({ kind: "event", id: "e1" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(paths()).toEqual([]);
  });

  it("starts nothing until what they may open is known", async () => {
    state.permissions = undefined;
    warm().record({ kind: "event", id: "e1" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(paths()).toEqual([]);
  });
});
