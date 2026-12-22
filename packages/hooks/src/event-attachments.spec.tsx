/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FrappLink, FrappLinkResolved } from "@repo/validation";
import {
  useAttachPicker,
  useEventAttachments,
  type SendAttachment,
} from "./event-attachments";
import type { EventPage } from "./event-page";
import { recentCandidates, type FrappLinkCandidate } from "./use-frapp-links";
import { createHookWrapper } from "./test-utils";

/**
 * Attaching to an event (#7974): what each row offers, a file on its way up
 * whether it lands, fails, is removed or the page is left first, and what
 * the picker makes of what is typed.
 */

const state = vi.hoisted(() => ({
  resolved: new Map<string, unknown>(),
  loading: false,
  candidates: [] as unknown[],
  documentsOn: true,
}));
vi.mock("./use-frapp-links", async (original) => ({
  ...(await original<typeof import("./use-frapp-links")>()),
  useFrappLinks: () => ({
    resolved: state.resolved,
    isLoading: state.loading,
  }),
  useFrappLinkCandidates: (
    _search: string,
    options: { leaveOut: (target: unknown) => boolean },
  ) => ({
    candidates: (state.candidates as FrappLinkCandidate[]).filter(
      (one) => !options.leaveOut(one.target),
    ),
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("./chapter-gates", () => ({
  useDocumentsOn: () => state.documentsOn,
  useMeetingsOn: () => true,
}));

type Ready = Extract<EventPage, { status: "ready" }>;
const answer = (
  key: string,
  over: Partial<FrappLinkResolved> = {},
): [string, FrappLinkResolved] => [
  key,
  { key, state: "ok", title: "Bylaws", date: null, author: null, ...over },
];
const DOC: FrappLink = { id: "l1", kind: "document", document_id: "d1" };
const WEB: FrappLink = {
  id: "l2",
  kind: "link",
  url: "https://docs.google.com/a",
  title: "Venues",
};

function setup({
  links = [],
  canEdit = true,
  hold = null,
  send = vi.fn(),
  client = {},
}: {
  links?: FrappLink[];
  canEdit?: boolean;
  hold?: string | null;
  send?: SendAttachment<string>;
  client?: unknown;
} = {}) {
  const say = { failed: vi.fn(), undo: vi.fn() };
  const held = { links, flush: vi.fn(async () => undefined) };
  const view = renderHook(
    () =>
      useEventAttachments<string>(
        { event: { id: "e1" }, canEdit } as unknown as Ready,
        {
          lists: {
            attachments: held.links,
            attachmentsHidden: 0,
            changeAttachments: (update: (all: FrappLink[]) => FrappLink[]) => {
              held.links = update(held.links);
            },
            flush: held.flush,
          },
        } as unknown as Parameters<typeof useEventAttachments>[1],
        { hold, send, say },
      ),
    { wrapper: createHookWrapper({ client, chapterId: "ch-1" }) },
  );
  return { ...view, held, say };
}

beforeEach(() => {
  state.resolved = new Map();
  state.loading = false;
  state.candidates = [];
  state.documentsOn = true;
});

describe("useEventAttachments: the rows", () => {
  it("offers an editor each kind's actions, Remove last", () => {
    state.resolved = new Map([
      answer("document:d1", { content_type: "application/pdf" }),
    ]);
    const { result } = setup({ links: [DOC, WEB] });
    expect(result.current.rows.map((row) => row.actions)).toEqual([
      ["download", "send-in-chat", "copy-link", "details", "remove"],
      ["copy-link", "rename", "remove"],
    ]);
    expect(result.current.rows[0]).toMatchObject({
      name: "Bylaws",
      detail: "PDF",
      opens: true,
    });
  });

  it("offers a reader the same without changing it, and no empty section", () => {
    state.resolved = new Map([answer("document:d1")]);
    const { result } = setup({ links: [DOC, WEB], canEdit: false });
    expect(result.current.rows.map((row) => row.actions)).toEqual([
      ["download", "send-in-chat", "copy-link", "details"],
      ["copy-link"],
    ]);
    expect(setup({ canEdit: false }).result.current.shown).toBe(false);
    expect(setup().result.current.shown).toBe(true);
    // A chapter whose plan has lapsed reads and doesn't change.
    expect(setup({ hold: "Plan ended" }).result.current.shown).toBe(false);
  });

  it("locks what isn't theirs, leaving only Remove", () => {
    state.resolved = new Map([
      answer("document:d1", { state: "hidden", title: null }),
    ]);
    const { result, say } = setup({ links: [DOC] });
    const row = result.current.rows[0]!;
    expect(row).toMatchObject({ locked: true, opens: false, muted: true });
    expect(row.actions).toEqual(["remove"]);
    act(() => result.current.remove(row));
    expect(say.undo.mock.calls[0]![0]).toBe("Removed the attachment");
  });

  it("puts a removed one back in its place", () => {
    state.resolved = new Map([answer("document:d1")]);
    const { result, held, say, rerender } = setup({ links: [DOC, WEB] });
    act(() => result.current.remove(result.current.rows[0]!));
    expect(held.links).toEqual([WEB]);
    rerender();
    act(() => say.undo.mock.calls[0]![2]());
    expect(held.links).toEqual([DOC, WEB]);
  });

  it("says so instead of going past ten when its place was taken", () => {
    const ten = Array.from({ length: 10 }, (_, at): FrappLink => ({
      ...WEB,
      id: `w${at}`,
      url: `https://a.com/${at}`,
    }));
    const { result, held, say, rerender } = setup({ links: ten });
    act(() => result.current.remove(result.current.rows[0]!));
    rerender();
    act(() => result.current.attachWeb("https://b.com/", "B"));
    rerender();
    expect(result.current.full).toBe(true);
    act(() => say.undo.mock.calls[0]![2]());
    expect(held.links).toHaveLength(10);
    expect(say.failed.mock.calls[0]![0]).toBe("Couldn't attach Venues.");
  });

  it("takes no files in a chapter without Documents", () => {
    expect(setup().result.current.takesFiles).toBe(true);
    state.documentsOn = false;
    expect(setup().result.current.takesFiles).toBe(false);
  });

  it("renames a web link, and calls it by its site when the name is cleared", () => {
    const { result, held } = setup({ links: [WEB] });
    act(() => result.current.rename(result.current.rows[0]!, "  "));
    expect(held.links[0]).toMatchObject({ title: "docs.google.com" });
  });
});

describe("useEventAttachments: a file on its way up", () => {
  it("shows it at once, then attaches the document it became", async () => {
    let land!: (sent: { documentId: string }) => void;
    const send = vi.fn(
      () => new Promise<{ documentId: string }>((done) => (land = done)),
    );
    const { result, held, rerender } = setup({ send });
    act(() => result.current.upload("bytes", "Room layout", "application/pdf"));
    expect(result.current.uploads).toMatchObject([
      { name: "Room layout", state: "sending" },
    ]);
    expect(result.current.count).toBe(1);
    await act(async () => land({ documentId: "d9" }));
    rerender();
    expect(result.current.uploads).toEqual([]);
    expect(held.links).toMatchObject([{ kind: "document", document_id: "d9" }]);
    // Named from the file while the server's answer is on its way.
    expect(result.current.rows[0]!.name).toBe("Room layout");
    expect(held.flush).toHaveBeenCalled();
  });

  it("keeps a failed one to try again with what it already sent", async () => {
    const send = vi
      .fn<SendAttachment<string>>()
      .mockResolvedValueOnce({ again: "sent", reason: "The event is over" })
      .mockResolvedValueOnce({ documentId: "d9" });
    const { result, held, say } = setup({ send });
    act(() => result.current.upload("bytes", "Room layout", "application/pdf"));
    await waitFor(() =>
      expect(result.current.uploads[0]?.state).toBe("failed"),
    );
    expect(say.failed).toHaveBeenCalledWith(
      "The event is over",
      "event-attachments: refused",
    );
    act(() => result.current.retryUpload(result.current.uploads[0]!.key));
    await waitFor(() => expect(result.current.uploads).toEqual([]));
    expect(send).toHaveBeenLastCalledWith("sent", "e1");
    expect(held.links).toHaveLength(1);
  });

  it("attaches nothing once it was removed on its way", async () => {
    let land!: (sent: { documentId: string }) => void;
    const send = vi.fn(
      () => new Promise<{ documentId: string }>((done) => (land = done)),
    );
    const { result, held } = setup({ send });
    act(() => result.current.upload("bytes", "Room layout", "application/pdf"));
    act(() => result.current.removeUpload(result.current.uploads[0]!.key));
    await act(async () => land({ documentId: "d9" }));
    expect(held.links).toEqual([]);
  });

  it("attaches to the event as it is now when the page was left first", async () => {
    let land!: (sent: { documentId: string }) => void;
    const send = vi.fn(
      () => new Promise<{ documentId: string }>((done) => (land = done)),
    );
    const GET = vi
      .fn()
      .mockResolvedValue({ data: { attachments: [WEB] }, error: undefined });
    const PATCH = vi.fn().mockResolvedValue({ data: {}, error: undefined });
    const { result, held, unmount } = setup({ send, client: { GET, PATCH } });
    act(() => result.current.upload("bytes", "Room layout", "application/pdf"));
    unmount();
    await act(async () => land({ documentId: "d9" }));
    await waitFor(() => expect(PATCH).toHaveBeenCalledTimes(1));
    expect(PATCH.mock.calls[0]![1].body.attachments).toMatchObject([
      { kind: "link", url: "https://docs.google.com/a" },
      { kind: "document", document_id: "d9" },
    ]);
    expect(held.links).toEqual([]);
  });

  /** An event the server keeps, each answer a tick away. */
  const server = (first: FrappLink[]) => {
    const kept = { links: first as unknown[] };
    const tick = () => new Promise((done) => setTimeout(done, 1));
    return {
      kept,
      GET: vi.fn(async () => {
        const attachments = kept.links;
        await tick();
        return { data: { attachments } };
      }),
      PATCH: vi.fn(
        async (_path: string, sent: { body: { attachments: unknown[] } }) => {
          await tick();
          kept.links = sent.body.attachments;
          return { data: {} };
        },
      ),
    };
  };

  it("keeps both of two that finish together after the page was left", async () => {
    const land: ((sent: { documentId: string }) => void)[] = [];
    const send = vi.fn(
      () => new Promise<{ documentId: string }>((done) => land.push(done)),
    );
    const client = server([]);
    const { result, unmount } = setup({ send, client });
    act(() => result.current.upload("a", "One", "application/pdf"));
    act(() => result.current.upload("b", "Two", "application/pdf"));
    unmount();
    land.forEach((done, at) => done({ documentId: `d${at}` }));
    await waitFor(() => expect(client.PATCH).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(client.kept.links).toMatchObject([
        { document_id: "d0" },
        { document_id: "d1" },
      ]),
    );
  });

  it("undoes a removal after leaving on the event as it is now", async () => {
    const LATER: FrappLink = { ...WEB, id: "l9", url: "https://later.com/" };
    const client = server([WEB, LATER]);
    const { result, say, unmount } = setup({ links: [DOC, WEB], client });
    act(() => result.current.remove(result.current.rows[0]!));
    unmount();
    say.undo.mock.calls[0]![2]();
    await waitFor(() =>
      expect(client.kept.links).toMatchObject([
        { id: "l1" },
        { id: "l2" },
        { id: "l9" },
      ]),
    );
  });

  it("tries an Undo again after leaving, when the save got no answer", async () => {
    const client = server([WEB]);
    const { result, say, unmount } = setup({ links: [DOC, WEB], client });
    act(() => result.current.remove(result.current.rows[0]!));
    unmount();
    client.PATCH.mockResolvedValueOnce({
      error: { statusCode: 500 },
    } as never);
    say.undo.mock.calls[0]![2]();
    await waitFor(() => expect(say.failed).toHaveBeenCalledOnce());
    const [line, , again] = say.failed.mock.calls[0]!;
    expect(line).toMatch(/^Couldn't attach .+\.$/);
    again();
    await waitFor(() =>
      expect(client.kept.links).toMatchObject([{ id: "l1" }, { id: "l2" }]),
    );
  });

  it("says so when the event filled up after the page was left", async () => {
    const full = Array.from({ length: 10 }, (_, at): FrappLink => ({
      ...WEB,
      id: `w${at}`,
      url: `https://a.com/${at}`,
    }));
    const client = server(full);
    let land!: (sent: { documentId: string }) => void;
    const send = vi.fn(
      () => new Promise<{ documentId: string }>((done) => (land = done)),
    );
    const { result, say, unmount } = setup({ send, client });
    act(() => result.current.upload("a", "One", "application/pdf"));
    unmount();
    land({ documentId: "d1" });
    await waitFor(() =>
      expect(say.failed.mock.calls[0]?.[0]).toBe("Couldn't attach One."),
    );
    // Trying again can't make room.
    expect(say.failed.mock.calls[0]?.[2]).toBeUndefined();
    expect(client.PATCH).not.toHaveBeenCalled();
  });
});

describe("useAttachPicker", () => {
  const ORIGINS = ["https://app.frapp.live"];
  const D1 = "11111111-1111-4111-8111-111111111111";
  const pick = (typed: string, links: FrappLink[] = []) =>
    renderHook(
      () =>
        useAttachPicker(typed, {
          open: true,
          eventId: "e1",
          links,
          origins: ORIGINS,
        }),
      { wrapper: createHookWrapper({ client: {}, chapterId: "ch-1" }) },
    ).result.current;

  it("leaves out what is attached and the event itself", () => {
    state.candidates = [
      {
        target: { kind: "document", document_id: "d1" },
        name: "A",
        kind: "document",
        date: null,
      },
      {
        target: { kind: "event", event_id: "e1" },
        name: "B",
        kind: "event",
        date: null,
      },
      {
        target: { kind: "event", event_id: "e2" },
        name: "C",
        kind: "event",
        date: null,
      },
    ];
    const picker = pick("", [DOC]);
    expect(picker).toMatchObject({ kind: "list", heading: "Recent" });
    expect(
      picker.kind === "list" && picker.options.map((one) => one.record.name),
    ).toEqual(["C"]);
  });

  it("offers a pasted address under a name, once", () => {
    expect(pick("https://docs.google.com/b")).toMatchObject({
      kind: "web",
      host: "docs.google.com",
      unmet: null,
    });
    expect(pick("https://docs.google.com/a", [WEB])).toMatchObject({
      unmet: "Already attached",
    });
  });

  it("finds the record a pasted Frapp address names", () => {
    const address = `https://app.frapp.live/documents?document=${D1}`;
    state.resolved = new Map([answer(`document:${D1}`)]);
    expect(pick(address)).toMatchObject({
      kind: "list",
      heading: null,
      options: [{ record: { name: "Bylaws", kind: "document" } }],
    });
    state.resolved = new Map([
      answer(`document:${D1}`, { state: "hidden", title: null }),
    ]);
    expect(pick(address)).toEqual({
      kind: "problem",
      line: "You don't have access",
    });
  });
});

describe("a pasted message link", () => {
  it("is the message, by its channel and who sent it, not a web link", () => {
    const channel = "22222222-2222-4222-8222-222222222222";
    const message = "33333333-3333-4333-8333-333333333333";
    const key = `message:${message}`;
    state.resolved = new Map([
      answer(key, { title: "general", author: "Alex Rivera" }),
    ]);
    const { result } = renderHook(
      () =>
        useAttachPicker(
          `https://app.frapp.live/chat?channel=${channel}&message=${message}`,
          {
            open: true,
            eventId: "e1",
            links: [],
            origins: ["https://app.frapp.live"],
          },
        ),
      { wrapper: createHookWrapper({ client: {}, chapterId: "ch-1" }) },
    );
    expect(result.current).toMatchObject({
      kind: "list",
      options: [
        {
          record: { kind: "message", name: "general" },
          detail: "Alex Rivera",
        },
      ],
    });
  });
});

describe("recentCandidates", () => {
  const NOW = new Date("2026-12-08T12:00:00Z");
  const one = (
    kind: Exclude<FrappLinkCandidate["kind"], "message">,
    name: string,
    date: string,
  ): FrappLinkCandidate => ({
    kind,
    name,
    date,
    target:
      kind === "document"
        ? { kind, document_id: name + date }
        : kind === "minutes"
          ? { kind, meeting_id: name + date }
          : { kind, event_id: name + date },
  });

  it("leads with files, so a busy calendar can't fill it", () => {
    const events = ["09", "10", "11", "12", "13"].map((day) =>
      one("event", `Event ${day}`, `2026-12-${day}T12:00:00Z`),
    );
    const files = ["01", "02", "03", "04"].map((day) =>
      one("document", `File ${day}`, `2026-11-${day}T12:00:00Z`),
    );
    const kinds = recentCandidates([...events, ...files], NOW).map(
      (each) => each.kind,
    );
    expect(kinds).toHaveLength(5);
    expect(kinds.filter((kind) => kind === "document")).toHaveLength(3);
  });

  it("offers a weekly meeting once, at its nearest", () => {
    const names = recentCandidates(
      [
        one("event", "Chapter meeting", "2026-12-20T12:00:00Z"),
        one("event", "Chapter meeting", "2026-12-13T12:00:00Z"),
        one("event", "Chapter meeting", "2026-12-06T12:00:00Z"),
      ],
      NOW,
    );
    expect(names.map((each) => each.date)).toEqual(["2026-12-06T12:00:00Z"]);
  });
});
