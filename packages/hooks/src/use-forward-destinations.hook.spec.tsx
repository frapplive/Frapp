/**
 * `useForwardDestinations` (#7062): the one list state web's Forward dialog
 * and the phone's Forward sheet draw. Which conversations may be offered is
 * `forward-destinations.spec.ts`'s; here, what the hook hands a picker:
 * the rows for the search, and whether the list is pending, failed with a
 * retry, or empty with which line.
 */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const read = vi.hoisted(() => ({
  data: undefined as unknown[] | undefined,
  isPending: false,
  isError: false,
  isFetching: false,
  error: null as unknown,
  refetch: vi.fn(),
}));
vi.mock("./use-chat", () => ({ useChannels: () => read }));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({
    byId: { u1: "Elias Brandt", u2: "Maya Kim" },
  }),
}));

import {
  FORWARD_NO_DESTINATIONS,
  FORWARD_NO_MATCHES,
  type ForwardPeopleRead,
} from "./forward-destinations";
import { useForwardDestinations } from "./use-forward-destinations";

const CHANNELS = [
  { id: "c2", name: "rides", type: "PUBLIC" },
  { id: "c1", name: "general", type: "PUBLIC" },
  { id: "c3", name: "announcements", type: "PUBLIC", can_post: false },
  { id: "c4", name: "chapter-audit", type: "PUBLIC", is_audit_log: true },
  { id: "d1", name: "", type: "DM", member_ids: ["u1", "u2"] },
];

const draw = (query = "", peopleRead?: ForwardPeopleRead) =>
  renderHook(() =>
    useForwardDestinations({ viewerId: "u1", query, peopleRead }),
  ).result.current;

describe("useForwardDestinations (#7062)", () => {
  beforeEach(() => {
    read.data = CHANNELS;
    read.isPending = false;
    read.isError = false;
    read.isFetching = false;
    read.error = null;
    read.refetch = vi.fn();
  });

  test("offers the postable conversations, channels then people, and narrows them by the search", () => {
    const all = draw();
    expect(all.shown.map((row) => row.label)).toEqual([
      "#general",
      "#rides",
      "Maya Kim",
    ]);
    expect(all).toMatchObject({ pending: false, failed: null, empty: null });
    expect(draw("#gen").shown.map((row) => row.label)).toEqual(["#general"]);
  });

  test("says when the search matches nothing, and when there is nowhere to post", () => {
    expect(draw("zzz")).toMatchObject({ shown: [], empty: FORWARD_NO_MATCHES });
    read.data = [CHANNELS[2], CHANNELS[3]];
    expect(draw()).toMatchObject({
      shown: [],
      empty: FORWARD_NO_DESTINATIONS,
    });
  });

  test("says nothing while the list is read", () => {
    read.data = undefined;
    read.isPending = true;
    expect(draw()).toMatchObject({ pending: true, empty: null, failed: null });
    // Nor while the people a To tell offers are read.
    read.data = CHANNELS;
    read.isPending = false;
    expect(draw("", { loading: true, failed: false })).toMatchObject({
      pending: true,
      empty: null,
    });
  });

  test("says an unread list failed, with a retry, never that there is nowhere to post", () => {
    const error = Object.assign(new Error("no answer"), { status: 503 });
    read.data = undefined;
    read.isError = true;
    read.error = error;
    const state = draw();
    expect(state).toMatchObject({ shown: [], empty: null });
    expect(state.failed?.error).toBe(error);
    state.failed?.retry?.();
    expect(read.refetch).toHaveBeenCalledTimes(1);
  });

  test("says the people failed when the conversations didn't, with the people's own retry", () => {
    const retry = vi.fn();
    const state = draw("", {
      loading: false,
      failed: true,
      error: "gone",
      retrying: false,
      retry,
    });
    expect(state.shown).toEqual([]);
    expect(state.failed).toEqual({ error: "gone", retrying: false, retry });
  });
});
