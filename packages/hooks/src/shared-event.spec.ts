import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  COMPOSER_CARD_WORDS,
  RECORD_MENTION_REMOVED_LABELS,
} from "@repo/validation";
import { useSharedEvent } from "./shared-event";

const data = vi.hoisted(() => ({
  resolved: undefined as unknown,
  event: { data: undefined, error: null } as { data: unknown; error: unknown },
  eventIds: [] as string[],
}));

vi.mock("./record-mentions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./record-mentions")>()),
  useRecordMention: () => ({ data: data.resolved }),
}));
vi.mock("./use-events", () => ({
  useEvent: (id: string) => {
    data.eventIds.push(id);
    return data.event;
  },
}));

const EVENT = {
  id: "e1",
  name: "Work Week Day 1",
  start_time: "2026-12-20T17:00:00Z",
  end_time: "2026-12-20T19:00:00Z",
  location: "Chapter house",
  point_value: 5,
  is_mandatory: false,
  created_at: "2026-12-01T00:00:00Z",
};

beforeEach(() => {
  data.resolved = undefined;
  data.event = { data: undefined, error: null };
  data.eventIds = [];
});

describe("useSharedEvent (#8279)", () => {
  it("never reads the event for a reader it doesn't invite", () => {
    data.resolved = { state: "hidden" };
    const { result } = renderHook(() => useSharedEvent("e1"));
    expect(result.current).toMatchObject({
      state: "hidden",
      title: COMPOSER_CARD_WORDS.privateEvent,
      event: null,
    });
    expect(data.eventIds.every((id) => id === "")).toBe(true);
  });

  it("draws the event as the reader reads it, once the resolve says ok", () => {
    data.resolved = { state: "ok", title: "Work Week Day 1" };
    data.event = { data: EVENT, error: null };
    const { result } = renderHook(() => useSharedEvent("e1"));
    expect(result.current.state).toBe("ok");
    expect(result.current.event).toMatchObject({
      event_id: "e1",
      name: "Work Week Day 1",
    });
    expect(data.eventIds).toContain("e1");
  });

  it("waits for the event, and says Removed if it was deleted meanwhile", () => {
    data.resolved = { state: "ok", title: "Work Week Day 1" };
    const waiting = renderHook(() => useSharedEvent("e1"));
    expect(waiting.result.current).toMatchObject({
      state: "loading",
      event: null,
    });
    data.event = { data: undefined, error: { status: 404 } };
    const gone = renderHook(() => useSharedEvent("e1"));
    expect(gone.result.current).toMatchObject({
      state: "removed",
      title: RECORD_MENTION_REMOVED_LABELS.event,
    });
  });
});
