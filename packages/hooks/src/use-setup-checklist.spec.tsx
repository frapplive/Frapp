import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  SETUP_CHECKLIST_DISMISS_KEY,
  SETUP_CHECKLIST_WORDS,
  TOAST_UNDO_WORD,
} from "@repo/validation";
import { createHookWrapper } from "./test-utils";
import {
  setupLineMeta,
  setupList,
  useHideSetup,
  useSetupChecklist,
  useSetupRow,
  useSetupRowState,
} from "./use-setup-checklist";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 22, 12);

type Line = Parameters<typeof setupLineMeta>[0];

const line = (key: Line["key"], over: Partial<Line> = {}): Line => ({
  key,
  done: false,
  count: null,
  waiting: null,
  only_you: false,
  name: null,
  starts_at: null,
  ...over,
});

const OFFICER = [
  "members:view",
  "members:invite",
  "roles:manage",
  "events:create",
  "events:update",
  "chapter_docs:upload",
];

let lines: Line[];
let membership: Record<string, unknown>;
let permissions: string[];
let setupFails: boolean;
let permissionsFail: boolean;
const setupReads = vi.fn();
const patch = vi.fn();

beforeEach(() => {
  lines = [
    line("members", { done: true, count: 12, waiting: 6 }),
    line("roles", { count: 1, only_you: true }),
  ];
  permissions = OFFICER;
  setupFails = false;
  permissionsFail = false;
  setupReads.mockClear();
  patch.mockReset().mockResolvedValue({ data: {} });
  membership = {
    chapter_id: "chapter-1",
    kind: "chapter",
    dismissed_ops_nudges: [],
    chapter: { created_at: new Date(Date.now() - 3 * DAY_MS).toISOString() },
  };
});

function wrapper() {
  const GET = vi.fn((path: string) => {
    switch (path) {
      case "/v1/chapters":
        return Promise.resolve({ data: [membership] });
      case "/v1/chapters/current":
        return Promise.resolve({
          data: { name: "Beta Theta Omega", enabled_modules: {} },
        });
      case "/v1/users/me/permissions":
        return Promise.resolve(
          permissionsFail
            ? { error: new Error("down") }
            : { data: { permissions } },
        );
      case "/v1/chapters/current/setup":
        setupReads();
        return Promise.resolve(
          setupFails ? { error: new Error("down") } : { data: { lines } },
        );
      default:
        throw new Error(`unexpected read: ${path}`);
    }
  });
  return createHookWrapper({
    client: { GET, PATCH: patch },
    chapterId: "chapter-1",
  });
}

describe("a line's words", () => {
  it.each<[string, Line, string]>([
    ["nobody else yet", line("members", { count: 1 }), "Just you so far"],
    [
      "members and invites",
      line("members", { done: true, count: 12, waiting: 6 }),
      "12 here, 6 invites waiting",
    ],
    [
      "one invite out",
      line("members", { done: true, count: 1, waiting: 1 }),
      "1 here, 1 invite waiting",
    ],
    [
      "members, no invites",
      line("members", { done: true, count: 12, waiting: 0 }),
      "12 here",
    ],
    [
      "only the viewer",
      line("roles", { count: 1, only_you: true }),
      "Only you have one",
    ],
    ["no officer at all", line("roles", { count: 0 }), "Nobody has one"],
    [
      "five officers",
      line("roles", { done: true, count: 5 }),
      "5 people have one",
    ],
    ["no event", line("event"), "Nothing on the calendar"],
    ["no season", line("council-season"), "No dates yet"],
    [
      "a season",
      line("council-season", { done: true, name: "Spring 2027" }),
      "Spring 2027",
    ],
    ["no form", line("council-form"), "Not open yet"],
    ["an open form", line("council-form", { done: true }), "Open"],
    ["no school address", line("council-school", { count: 0 }), "Optional"],
    [
      "one school address",
      line("council-school", {
        done: true,
        count: 1,
        name: "greeklife@example.edu",
      }),
      "greeklife@example.edu",
    ],
    [
      "two school addresses",
      line("council-school", { done: true, count: 2 }),
      "2 addresses",
    ],
    [
      "a timed event",
      line("event", {
        done: true,
        name: "Chapter meeting",
        starts_at: new Date(2026, 11, 27, 18).toISOString(),
      }),
      "Chapter meeting, Sunday",
    ],
    [
      // By its own day in every zone, never the midnight before.
      "an all-day event",
      line("event", { done: true, name: "Move-in", starts_at: "2026-12-23" }),
      "Move-in, Tomorrow",
    ],
    ["no document", line("document"), "Nothing in Resources"],
    ["a document", line("document", { done: true, name: "Bylaws" }), "Bylaws"],
  ])("says %s", (_, given, words) => {
    expect(setupLineMeta(given, NOW)).toBe(words);
  });

  it("counts what is done out of the lines this officer has", () => {
    expect(setupList(lines, NOW)).toMatchObject({
      done: 1,
      total: 2,
      progress: "1 of 2 done",
    });
  });

  it("lists a council's optional line and doesn't count it", () => {
    const council = [
      line("council-chapters", { done: true, count: 3 }),
      line("council-season"),
      line("council-school", { count: 0 }),
    ];
    expect(setupList(council, NOW)).toMatchObject({ done: 1, total: 2 });
    expect(setupList(council, NOW).rows).toHaveLength(3);
  });
});

describe("useSetupChecklist (#6563)", () => {
  const read = (options?: { inFront: boolean }) =>
    renderHook(
      (props: { inFront: boolean } | undefined) => useSetupChecklist(props),
      {
        wrapper: wrapper(),
        initialProps: options,
      },
    );

  it("reads the lines for an officer of a new chapter", async () => {
    const { result } = read();
    await waitFor(() => expect(result.current.list).not.toBeNull());
    expect(result.current).toMatchObject({
      offered: true,
      title: SETUP_CHECKLIST_WORDS.title,
      list: { done: 1, total: 2 },
      finished: false,
    });
  });

  it("is finished for a council that shares nothing with its school", async () => {
    membership.kind = "council";
    permissions = ["council:chapters_manage", "council:recruitment_manage"];
    lines = [
      line("council-chapters", { done: true, count: 3 }),
      line("council-school", { count: 0 }),
    ];
    const { result } = read();
    await waitFor(() => expect(result.current.finished).toBe(true));
  });

  it.each<[string, () => void]>([
    [
      "a chapter past its first 60 days",
      () => {
        membership.chapter = {
          created_at: new Date(Date.now() - 61 * DAY_MS).toISOString(),
        };
      },
    ],
    [
      "a council's member who can do no line of its own",
      () => {
        membership.kind = "council";
        permissions = ["members:view", "roles:manage"];
      },
    ],
    [
      "a member who can do no line",
      () => void (permissions = ["members:view", "events:create"]),
    ],
    [
      "an officer who hid it",
      () =>
        void (membership.dismissed_ops_nudges = [SETUP_CHECKLIST_DISMISS_KEY]),
    ],
  ])("never asks for %s", async (_, arrange) => {
    arrange();
    const { result } = read();
    await waitFor(() => expect(result.current.offered).toBe(false));
    expect(result.current.list).toBeNull();
    expect(setupReads).not.toHaveBeenCalled();
  });

  it("shows only the lines the officer can do now", async () => {
    permissions = ["roles:manage"];
    const { result } = read();
    await waitFor(() =>
      expect(result.current.list?.rows.map((row) => row.key)).toEqual([
        "roles",
      ]),
    );
  });

  it("asks again when the member comes back to it", async () => {
    const { result, rerender } = read({ inFront: true });
    await waitFor(() => expect(result.current.list?.done).toBe(1));
    rerender({ inFront: false });
    lines = [lines[0]!, line("roles", { done: true, count: 2 })];
    rerender({ inFront: true });
    await waitFor(() => expect(result.current.list?.done).toBe(2));
  });

  it("says it failed, and loads on Try again", async () => {
    setupFails = true;
    const { result } = read();
    await waitFor(() => expect(result.current.failed).toBe(true));
    setupFails = false;
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.list).not.toBeNull());
    expect(result.current.failed).toBe(false);
  });

  it("says so too when it can't learn what the officer can do", async () => {
    permissionsFail = true;
    const { result } = read();
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.offered).toBeNull();
    permissionsFail = false;
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.list).not.toBeNull());
    expect(result.current.failed).toBe(false);
  });
});

describe("useSetupRow", () => {
  const row = (options: { inFront?: boolean; pageOpen?: boolean } = {}) =>
    renderHook((props) => useSetupRow(props), {
      wrapper: wrapper(),
      initialProps: options,
    });
  const allDone = () => {
    lines = [
      line("members", { done: true, count: 12 }),
      line("roles", { done: true, count: 5 }),
      line("event", { done: true, name: "Chapter meeting" }),
      line("document", { done: true, name: "Bylaws" }),
    ];
  };

  it("draws while a line is left, and nothing when the read failed", async () => {
    const { result } = row();
    await waitFor(() =>
      expect(result.current?.list.progress).toBe("1 of 2 done"),
    );
    expect(patch).not.toHaveBeenCalled();

    setupFails = true;
    const failed = row();
    await waitFor(() => expect(setupReads).toHaveBeenCalledTimes(2));
    expect(failed.result.current).toBeNull();
  });

  it("holds its place until its reads are back, and lets go when one failed", async () => {
    const state = () =>
      renderHook(() => useSetupRowState(), { wrapper: wrapper() }).result;
    const read = state();
    expect(read.current).toBe("coming");
    await waitFor(() => expect(read.current).toBe("in"));
    setupFails = true;
    const failed = state();
    await waitFor(() => expect(failed.current).toBe("missing"));
  });

  it("goes for good once every line is done", async () => {
    allDone();
    const { result } = row();
    await waitFor(() => expect(patch).toHaveBeenCalledOnce());
    expect(patch).toHaveBeenCalledWith("/v1/members/me/ops-nudges/dismiss", {
      body: { module_key: SETUP_CHECKLIST_DISMISS_KEY, dismissed: true },
    });
    expect(result.current).toBeNull();
  });

  it("stays, done, while its page is open, then goes", async () => {
    allDone();
    const { result, rerender } = row({ pageOpen: true });
    await waitFor(() =>
      expect(result.current?.list.progress).toBe("4 of 4 done"),
    );
    expect(patch).not.toHaveBeenCalled();
    rerender({ pageOpen: false });
    await waitFor(() => expect(patch).toHaveBeenCalledOnce());
    expect(result.current).toBeNull();
  });

  it.each([
    ["no line", () => void (lines = [])],
    ["fewer lines than it was asked for", () => void lines.pop()],
  ])("isn't put away by an answer with %s", async (_, arrange) => {
    allDone();
    arrange();
    row();
    await waitFor(() => expect(setupReads).toHaveBeenCalled());
    await act(async () => {});
    expect(patch).not.toHaveBeenCalled();
  });

  it("isn't put away by a previewed role whose lines are all done", async () => {
    permissions = ["members:invite"];
    const { result } = row();
    await waitFor(() =>
      expect(result.current?.list.progress).toBe("1 of 1 done"),
    );
    expect(patch).not.toHaveBeenCalled();
  });
});

describe("useHideSetup", () => {
  function hide() {
    const notify = vi.fn();
    const { result } = renderHook(() => useHideSetup(notify), {
      wrapper: wrapper(),
    });
    act(() => result.current());
    return notify;
  }

  it("hides it, and brings it back once from Undo", async () => {
    const notify = hide();
    await waitFor(() => expect(notify).toHaveBeenCalledOnce());
    const notice = notify.mock.calls[0]![0];
    expect(notice).toMatchObject({
      line: SETUP_CHECKLIST_WORDS.hidden,
      action: { label: TOAST_UNDO_WORD },
    });
    act(() => {
      notice.action.onAction();
      notice.action.onAction();
    });
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(2));
    expect(patch.mock.calls[1]![1]).toEqual({
      body: { module_key: SETUP_CHECKLIST_DISMISS_KEY, dismissed: false },
    });
  });

  it("says so when it couldn't be saved", async () => {
    patch.mockResolvedValueOnce({ error: { statusCode: 500 } });
    const notify = hide();
    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith({
        line: SETUP_CHECKLIST_WORDS.hideFailed,
        failed: true,
        again: expect.any(Function),
      }),
    );
    act(() => notify.mock.calls[0]![0].again());
    await waitFor(() =>
      expect(notify).toHaveBeenLastCalledWith(
        expect.objectContaining({ line: SETUP_CHECKLIST_WORDS.hidden }),
      ),
    );
  });

  it("gives the reason, and no Try again, when it is refused", async () => {
    patch.mockResolvedValueOnce({ error: { statusCode: 403 } });
    const notify = hide();
    await waitFor(() => expect(notify).toHaveBeenCalledOnce());
    const notice = notify.mock.calls[0]![0];
    expect(notice.failed).toBe(true);
    expect(notice.again).toBeUndefined();
    expect(notice.line).toMatch(/^Couldn't save that\. ./);
  });
});
