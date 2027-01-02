import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EVENT_FORM_LABELS } from "@repo/chat-core/event-form";
import { useEventHeadEdit } from "./event-head-edit";
import { createHookWrapper } from "./test-utils";
import { useEvents } from "./use-events";

// A weekly meeting, so a change to it asks "Change which events?" first.
const weekly = {
  id: "e1",
  name: "Chapter",
  start_time: "2030-12-13T02:45:00.000Z",
  end_time: "2030-12-13T04:00:00.000Z",
  parent_event_id: null,
  recurrence_rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TH;COUNT=10;TZID=UTC",
  location: "Alumni Hall",
  description: "Bring dues.",
  point_value: 10,
  is_mandatory: true,
  others_invited: true,
};

function setup(patch = vi.fn().mockResolvedValue({ data: { id: "e1" } })) {
  const client = {
    GET: vi.fn(async (path: string) =>
      path === "/v1/events/{id}" ? { data: weekly } : { data: [weekly] },
    ),
    PATCH: patch,
  };
  const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });
  const view = renderHook(() => useEventHeadEdit("e1", { onLeave: vi.fn() }), {
    wrapper,
  });
  return { client, view };
}

describe("useEventHeadEdit and Change which events? (review, 2026-12-16)", () => {
  it("waits on the question, and a Cancel gives the change back as not saved", async () => {
    const { client, view } = setup();
    await waitFor(() => expect(view.result.current.ready).toBe(true));
    let saved: Promise<boolean> | null = null;
    act(() => {
      saved = view.result.current.save("name", (draft) => ({
        ...draft,
        name: "Chapter meeting",
      }));
    });
    await waitFor(() => expect(view.result.current.asking).not.toBeNull());
    act(() => view.result.current.cancel());
    await expect(saved!).resolves.toBe(false);
    expect(client.PATCH).not.toHaveBeenCalled();
  });

  it("sends the change with the picked scope once answered, then reports it saved", async () => {
    const { client, view } = setup();
    await waitFor(() => expect(view.result.current.ready).toBe(true));
    let saved: Promise<boolean> | null = null;
    act(() => {
      saved = view.result.current.save("name", (draft) => ({
        ...draft,
        name: "Chapter meeting",
      }));
    });
    await waitFor(() => expect(view.result.current.asking).not.toBeNull());
    act(() => view.result.current.answer("instance"));
    await expect(saved!).resolves.toBe(true);
    expect(client.PATCH).toHaveBeenCalledTimes(1);
  });

  it("reports a refused answer as not saved, with the series' reason", async () => {
    const refused = vi.fn().mockResolvedValue({
      error: { message: "nope" },
      response: { status: 422 },
    });
    const { view } = setup(refused);
    await waitFor(() => expect(view.result.current.ready).toBe(true));
    let saved: Promise<boolean> | null = null;
    act(() => {
      saved = view.result.current.save("where", (draft) => ({
        ...draft,
        location: "Library",
      }));
    });
    await waitFor(() => expect(view.result.current.asking).not.toBeNull());
    act(() => view.result.current.answer("series"));
    await expect(saved!).resolves.toBe(false);
    await waitFor(() =>
      expect(view.result.current.failure).toEqual(expect.any(String)),
    );
  });

  it("blames the times only for an edit the server refused, never for a fault on the way (#8544)", async () => {
    const move = (status: number) => {
      const patch = vi.fn().mockResolvedValue({
        error: { statusCode: status },
        response: { ok: false, status },
      });
      return setup(patch).view;
    };
    for (const [status, words] of [
      [500, EVENT_FORM_LABELS.notSaved],
      [400, EVENT_FORM_LABELS.cantSave],
    ] as const) {
      const view = move(status);
      await waitFor(() => expect(view.result.current.ready).toBe(true));
      act(() => {
        void view.result.current.save("when", (draft) => ({
          ...draft,
          endTime: "23:30",
        }));
      });
      await waitFor(() => expect(view.result.current.asking).not.toBeNull());
      act(() => view.result.current.answer("instance"));
      await waitFor(() => expect(view.result.current.failure).toBe(words));
      view.unmount();
    }
  });
});

describe("useEventHeadEdit on an event that doesn't repeat", () => {
  it("stays ready while another page reads every event", async () => {
    const client = {
      GET: vi.fn((path: string) =>
        path === "/v1/events/{id}"
          ? Promise.resolve({ data: { ...weekly, recurrence_rule: null } })
          : new Promise(() => {}),
      ),
    };
    const view = renderHook(
      ({ reads }) => ({
        head: useEventHeadEdit("e1", { onLeave: vi.fn() }),
        list: useEvents({ enabled: reads }),
      }),
      {
        wrapper: createHookWrapper({ client, chapterId: "chapter-1" }),
        initialProps: { reads: false },
      },
    );
    await waitFor(() => expect(view.result.current.head.ready).toBe(true));
    view.rerender({ reads: true });
    await waitFor(() => expect(view.result.current.list.isFetching).toBe(true));
    expect(view.result.current.head.ready).toBe(true);
  });
});
