import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ASK_ATTACH_COPY,
  ASK_ATTACHED_MAX,
  ASK_PHOTOS_MAX,
  type AskAttachedShown,
} from "@repo/validation";
import {
  channelChoices,
  createAskFieldStore,
  eventChoices,
  taskChoices,
  useAskAttachments,
  useAskOpenedRecord,
  useAskPhotos,
} from "./ask-attach";

const reads = vi.hoisted(() => ({
  channels: [] as { id: string; name: string; type: string }[],
}));
vi.mock("./use-chat", () => ({
  useChannels: () => ({ data: reads.channels }),
}));
vi.mock("./use-events", () => ({
  useEvent: (id: string) => ({
    data: id ? { id, name: "Work Week Day 1" } : undefined,
  }),
  useEvents: () => ({ data: [] }),
}));
vi.mock("./use-frapp-client", () => ({ useFrappClient: () => ({}) }));
vi.mock("./use-tasks", () => ({
  useTask: (id: string) => ({
    data: id ? { id, title: "Fix the fan" } : undefined,
  }),
  useTasks: () => ({ data: [] }),
}));

// Paul, 2026-12-19: Ask's + attaches chats, events and tasks, one model for
// web and the phone.
const FORMAL: AskAttachedShown = { kind: "event", id: "e1", name: "Formal" };
const GENERAL: AskAttachedShown = {
  kind: "channel",
  id: "c1",
  name: "general",
};
const record = (n: number): AskAttachedShown => ({
  kind: "task",
  id: `t${n}`,
  name: `Task ${n}`,
});

/** A field drawn on `field`, which outlives the screen drawing it. */
const attachments = (
  opened: AskAttachedShown | null,
  field = createAskFieldStore(),
) => renderHook(() => useAskAttachments(opened, field));
const photosOn = (field = createAskFieldStore()) =>
  renderHook(() => useAskPhotos(field));

describe("useAskAttachments", () => {
  it("leads with the opened record, adds picks once each, and caps them", () => {
    const { result } = attachments(FORMAL);
    act(() => result.current.add(GENERAL));
    act(() => result.current.add(GENERAL));
    act(() => result.current.add(FORMAL));
    expect(result.current.chips).toEqual([FORMAL, GENERAL]);
    for (let n = 0; n < ASK_ATTACHED_MAX; n += 1) {
      act(() => result.current.add(record(n)));
    }
    expect(result.current.chips).toHaveLength(ASK_ATTACHED_MAX);
    expect(result.current.full).toBe(true);
  });

  it("keeps the opened record after a send, and drops the picks", () => {
    const { result } = attachments(FORMAL);
    act(() => result.current.add(GENERAL));
    act(() => result.current.sent());
    expect(result.current.chips).toEqual([FORMAL]);
  });

  it("takes the opened record off with its X until another record opens", () => {
    const field = createAskFieldStore();
    const { result, rerender } = renderHook(
      ({ opened }: { opened: AskAttachedShown | null }) =>
        useAskAttachments(opened, field),
      { initialProps: { opened: FORMAL } },
    );
    act(() => result.current.remove(FORMAL));
    expect(result.current.chips).toEqual([]);
    rerender({ opened: GENERAL });
    expect(result.current.chips).toEqual([GENERAL]);
    rerender({ opened: FORMAL });
    expect(result.current.chips).toEqual([FORMAL]);
  });

  // The review of #8548: All threads and back dropped both.
  it("is as it was left when its screen closes and opens again", () => {
    const field = createAskFieldStore();
    const first = attachments(FORMAL, field);
    act(() => first.result.current.remove(FORMAL));
    act(() => first.result.current.add(GENERAL));
    first.unmount();
    expect(attachments(FORMAL, field).result.current.chips).toEqual([GENERAL]);
    expect(attachments(FORMAL).result.current.chips).toEqual([FORMAL]);
  });
});

describe("what the + offers", () => {
  const now = new Date("2026-12-19T17:00:00.000Z");

  it("lists channels by name, never a direct message or the audit log", () => {
    expect(
      channelChoices([
        { id: "c2", name: "rush", type: "TEXT" },
        { id: "c1", name: "general", type: "TEXT" },
        { id: "d1", name: "dm", type: "DM" },
        { id: "a1", name: "audit", type: "TEXT", is_audit_log: true },
      ]).map((row) => row.name),
    ).toEqual(["general", "rush"]);
  });

  it("lists events coming up soonest first, then earlier ones latest first", () => {
    const event = (id: string, start: string, end: string) => ({
      id,
      name: id,
      start_time: start,
      end_time: end,
    });
    const rows = eventChoices(
      [
        event("past-1", "2026-12-01T23:00:00Z", "2026-12-02T01:00:00Z"),
        event("later", "2027-01-08T02:00:00Z", "2027-01-08T04:00:00Z"),
        event("past-2", "2026-12-10T23:00:00Z", "2026-12-11T01:00:00Z"),
        event("soon", "2026-12-20T23:00:00Z", "2026-12-21T01:00:00Z"),
      ],
      now,
    );
    expect(rows.map((row) => [row.id, row.section])).toEqual([
      ["soon", "coming"],
      ["later", "coming"],
      ["past-2", "earlier"],
      ["past-1", "earlier"],
    ]);
    expect(rows[0]!.detail).toBeTruthy();
  });

  it("lists open tasks first, soonest due", () => {
    const rows = taskChoices(
      [
        {
          id: "done",
          title: "Done",
          status: "COMPLETED",
          due_date: "2026-12-01",
        },
        { id: "later", title: "Later", status: "TODO", due_date: "2027-01-10" },
        { id: "soon", title: "Soon", status: "TODO", due_date: "2026-12-21" },
      ],
      now,
    );
    expect(rows.map((row) => row.id)).toEqual(["soon", "later", "done"]);
  });
});

describe("useAskOpenedRecord", () => {
  const named = (opened: Parameters<typeof useAskOpenedRecord>[0]) =>
    renderHook(() => useAskOpenedRecord(opened)).result.current;

  it("names an opened event, task or channel, once read", () => {
    reads.channels = [{ id: "c1", name: "general", type: "PUBLIC" }];
    expect(named({ kind: "event", id: "e1" })).toEqual({
      kind: "event",
      id: "e1",
      name: "Work Week Day 1",
    });
    expect(named({ kind: "task", id: "t1" })).toEqual({
      kind: "task",
      id: "t1",
      name: "Fix the fan",
    });
    expect(named({ kind: "channel", id: "c1" })).toEqual(GENERAL);
    expect(named({ kind: "channel", id: "gone" })).toBeNull();
    expect(named(null)).toBeNull();
  });

  it("never names a direct conversation, whose name is its members' ids", () => {
    reads.channels = [
      { id: "d1", name: "dm-u1-u2", type: "DM" },
      { id: "g1", name: "group-dm-1700000000", type: "GROUP_DM" },
    ];
    expect(named({ kind: "channel", id: "d1" })).toBeNull();
    expect(named({ kind: "channel", id: "g1" })).toBeNull();
  });
});

// Paul, 2026-12-19: "let user send images" (#8327).
describe("useAskPhotos", () => {
  const settled = () => act(() => Promise.resolve());

  it("draws a photo at once, and lets Send go only once it is up", async () => {
    let finish: (path: string) => void = () => undefined;
    const { result } = photosOn();
    act(() =>
      result.current.add(
        "blob:one",
        () => new Promise<string>((resolve) => (finish = resolve)),
      ),
    );
    expect(result.current.chips).toMatchObject([
      { url: "blob:one", status: "uploading" },
    ]);
    expect(result.current.unmet).toBe(ASK_ATTACH_COPY.photoUploading);
    expect(result.current.ready()).toEqual([]);
    await act(async () => finish("c/u/one.jpg"));
    expect(result.current.unmet).toBeNull();
    expect(result.current.ready()).toEqual([
      { url: "blob:one", storagePath: "c/u/one.jpg" },
    ]);
  });

  it("holds Send on a photo that didn't go up until its X", async () => {
    const { result } = photosOn();
    act(() =>
      result.current.add("blob:one", () => Promise.reject(new Error("no"))),
    );
    await settled();
    expect(result.current.chips[0]!.status).toBe("failed");
    expect(result.current.unmet).toBe(ASK_ATTACH_COPY.photoNotUp);
    act(() => result.current.remove(result.current.chips[0]!.key));
    expect(result.current.unmet).toBeNull();
  });

  it("offers every photo that didn't go up as one failure, and one retry", async () => {
    const upload = (path: string) =>
      vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(new Error("no"))
        .mockResolvedValueOnce(path);
    const { result } = photosOn();
    expect(result.current.failure).toBeNull();
    act(() => result.current.add("file:one", upload("c/u/one.jpg")));
    act(() => result.current.add("file:two", upload("c/u/two.jpg")));
    await settled();
    expect(result.current.failure).toEqual({
      line: ASK_ATTACH_COPY.photoFailed,
      retry: true,
    });
    act(() => result.current.retryFailed());
    expect(result.current.failure).toBeNull();
    await settled();
    expect(result.current.ready()).toHaveLength(2);
  });

  it("tries a photo that didn't go up again", async () => {
    const upload = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("no"))
      .mockResolvedValueOnce("c/u/one.jpg");
    const { result } = photosOn();
    act(() => result.current.add("file:one", upload));
    await settled();
    expect(result.current.chips[0]!.status).toBe("failed");
    act(() => result.current.retry(result.current.chips[0]!.key));
    expect(result.current.chips[0]!.status).toBe("uploading");
    await settled();
    expect(result.current.ready()).toEqual([
      { url: "file:one", storagePath: "c/u/one.jpg" },
    ]);
  });

  it("takes at most one question's photos, and an upload after its X changes nothing", async () => {
    let finish: (path: string) => void = () => undefined;
    const { result } = photosOn();
    act(() =>
      result.current.add(
        "blob:0",
        () => new Promise<string>((resolve) => (finish = resolve)),
      ),
    );
    for (let n = 1; n <= ASK_PHOTOS_MAX; n += 1) {
      act(() => result.current.add(`blob:${n}`, async () => `c/u/${n}.jpg`));
    }
    await settled();
    expect(result.current.chips).toHaveLength(ASK_PHOTOS_MAX);
    expect(result.current.full).toBe(true);
    act(() => result.current.remove(result.current.chips[0]!.key));
    await act(async () => finish("c/u/0.jpg"));
    expect(result.current.chips.map((chip) => chip.url)).toEqual([
      "blob:1",
      "blob:2",
      "blob:3",
    ]);
  });

  it("finishes going up after its screen closed", async () => {
    const field = createAskFieldStore();
    let finish: (path: string) => void = () => undefined;
    const first = photosOn(field);
    act(() =>
      first.result.current.add(
        "blob:one",
        () => new Promise<string>((resolve) => (finish = resolve)),
      ),
    );
    first.unmount();
    await act(async () => finish("c/u/one.jpg"));
    expect(photosOn(field).result.current.ready()).toEqual([
      { url: "blob:one", storagePath: "c/u/one.jpg" },
    ]);
  });

  it("clears with the question that took them", async () => {
    const { result } = attachments(null);
    act(() => result.current.photos.add("blob:one", async () => "c/u/one.jpg"));
    await settled();
    act(() => result.current.sent());
    expect(result.current.photos.chips).toEqual([]);
  });
});
