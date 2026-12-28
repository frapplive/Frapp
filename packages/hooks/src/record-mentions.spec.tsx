/** @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FrappLinkResolved } from "@repo/validation";
import {
  recordMentionKeys,
  recordMentionShown,
  sharedRecordShown,
  useRecordMention,
  useRecordMentionLabelFor,
} from "./record-mentions";
import { taskMentionKeys } from "./task-mentions";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const answer = (
  key: string,
  extra: Partial<FrappLinkResolved> = {},
): FrappLinkResolved => ({
  key,
  state: "ok",
  title: key,
  date: null,
  author: null,
  ...extra,
});

describe("useRecordMention (#6843)", () => {
  it("asks once for every pill that mounts together, and matches each answer back", async () => {
    const post = vi.fn(
      async (
        _path: string,
        init: { body: { targets: Record<string, string>[] } },
      ) => ({
        data: {
          links: init.body.targets.map((target) =>
            target.kind === "event"
              ? answer(`event:${target.event_id}`)
              : answer(`document:${target.document_id}`, {
                  state: "hidden",
                  title: null,
                }),
          ),
        },
        error: null,
      }),
    );
    const wrapper = createHookWrapper({
      client: { POST: post },
      queryClient: createTestQueryClient(),
      chapterId: "chapter-1",
      displayName: "RecordMentionWrapper",
    });
    const { result } = renderHook(
      () => [
        useRecordMention({ kind: "event", id: "a" }),
        useRecordMention({ kind: "document", id: "a" }),
        useRecordMention({ kind: "event", id: "a" }),
      ],
      { wrapper },
    );
    await waitFor(() =>
      expect(result.current.every((q) => q.isSuccess)).toBe(true),
    );
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]?.[0]).toBe("/v1/frapp-links/resolve");
    expect(post.mock.calls[0]?.[1].body.targets).toEqual([
      { kind: "event", event_id: "a" },
      { kind: "document", document_id: "a" },
    ]);
    expect(result.current[0]?.data?.title).toBe("event:a");
    expect(result.current[1]?.data?.state).toBe("hidden");
  });

  it("answers null for a record the API left out, and leaves a failed read undefined", async () => {
    const empty = vi.fn(async () => ({ data: { links: [] }, error: null }));
    const first = renderHook(
      () => useRecordMention({ kind: "event", id: "gone" }),
      {
        wrapper: createHookWrapper({
          client: { POST: empty },
          queryClient: createTestQueryClient(),
          chapterId: "chapter-1",
          displayName: "RecordMentionWrapper",
        }),
      },
    );
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    expect(first.result.current.data).toBeNull();

    const refused = vi.fn(async () => ({ data: null, error: { status: 403 } }));
    const second = renderHook(
      () => useRecordMention({ kind: "event", id: "a" }),
      {
        wrapper: createHookWrapper({
          client: { POST: refused },
          queryClient: createTestQueryClient(),
          chapterId: "chapter-1",
          displayName: "RecordMentionWrapper",
        }),
      },
    );
    await waitFor(() => expect(second.result.current.isError).toBe(true));
    expect(second.result.current.data).toBeUndefined();
  });
});

describe("recordMentionShown", () => {
  const now = new Date("2026-11-28T12:00:00");

  it("says an event's name and day, and a document's name and Document", () => {
    expect(
      recordMentionShown(
        "event",
        answer("e", { title: "Formal", date: "2026-12-01T19:00:00" }),
        now,
      ),
    ).toEqual({
      title: "Formal",
      facts: [{ says: "Tuesday, December 1" }],
      quiet: false,
      opens: true,
    });
    expect(
      recordMentionShown("document", answer("d", { title: "Bylaws" }), now),
    ).toEqual({
      title: "Bylaws",
      facts: [{ says: "Document" }],
      quiet: false,
      opens: true,
    });
  });

  it("never opens or names a record that is hidden, removed or still being read", () => {
    const quiet = (title: string) => ({
      title,
      facts: [],
      quiet: true,
      opens: false,
    });
    expect(
      recordMentionShown(
        "event",
        answer("e", { state: "hidden", title: null }),
        now,
      ),
    ).toEqual(quiet("an event"));
    expect(
      recordMentionShown("document", answer("d", { state: "removed" }), now),
    ).toEqual(quiet("Removed document"));
    expect(recordMentionShown("event", null, now)).toEqual(
      quiet("Removed event"),
    );
    expect(recordMentionShown("document", undefined, now)).toEqual(
      quiet("Document"),
    );
  });
});

describe("sharedRecordShown (#8187, #8279)", () => {
  it("names the document and its folder only for a reader who may open it", () => {
    expect(
      sharedRecordShown(
        "document",
        answer("d", { title: "Bylaws", folder: "Exec" }),
      ),
    ).toEqual({ state: "ok", title: "Bylaws", line: "Exec" });
    expect(
      sharedRecordShown(
        "document",
        answer("d", { title: "Bylaws", folder: null }),
      ),
    ).toEqual({ state: "ok", title: "Bylaws", line: "Chapter Files" });
  });

  it("says Private document, never a name, to a reader who can't open it", () => {
    expect(
      sharedRecordShown(
        "document",
        answer("d", { state: "hidden", title: null }),
      ),
    ).toEqual({ state: "hidden", title: "Private document", line: null });
  });

  it("says Removed document once it is gone, and Document while it is read", () => {
    expect(
      sharedRecordShown("document", answer("d", { state: "removed" })),
    ).toEqual({
      state: "removed",
      title: "Removed document",
      line: null,
    });
    expect(sharedRecordShown("document", null).state).toBe("removed");
    expect(sharedRecordShown("document", undefined)).toEqual({
      state: "loading",
      title: "Document",
      line: null,
    });
  });

  it("says Private event, and that the reader isn't invited, for an event that hides itself (#8279)", () => {
    expect(
      sharedRecordShown("event", answer("e", { state: "hidden", title: null })),
    ).toEqual({
      state: "hidden",
      title: "Private event",
      line: "You aren't invited to this one",
    });
    expect(
      sharedRecordShown("event", answer("e", { title: "Work Week Day 1" })),
    ).toEqual({ state: "ok", title: "Work Week Day 1", line: null });
    expect(sharedRecordShown("event", null).title).toBe("Removed event");
    expect(sharedRecordShown("event", undefined).title).toBe("Event");
  });
});

describe("useRecordMentionLabelFor", () => {
  it("labels each kind with what its pill says, from the pill's cache", () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(
      recordMentionKeys.one("chapter-1", { kind: "event", id: "e1" }),
      answer("event:e1", { title: "Formal" }),
    );
    queryClient.setQueryData(
      recordMentionKeys.one("chapter-1", { kind: "document", id: "d1" }),
      answer("document:d1", { state: "hidden", title: null }),
    );
    queryClient.setQueryData(taskMentionKeys.one("chapter-1", "t1"), {
      task_id: "t1",
      state: "ok",
      title: "Book the venue",
    });
    const { result } = renderHook(() => useRecordMentionLabelFor(), {
      wrapper: createHookWrapper({
        client: {},
        queryClient,
        chapterId: "chapter-1",
        displayName: "RecordMentionWrapper",
      }),
    });
    expect(result.current({ kind: "event", id: "e1" })).toBe("+Formal");
    expect(result.current({ kind: "document", id: "d1" })).toBe("+a document");
    expect(result.current({ kind: "task", id: "t1" })).toBe("+Book the venue");
    expect(result.current({ kind: "event", id: "unread" })).toBe("+Event");
  });
});
