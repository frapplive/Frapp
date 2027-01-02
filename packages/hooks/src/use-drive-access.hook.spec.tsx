import { act, renderHook } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHookWrapper } from "./test-utils";

const record = vi.hoisted(() => vi.fn());
vi.mock("@repo/observability/identified-posthog", () => ({ record }));

import type { DriveAccess, DriveAccessReview } from "./drive-access";
import { documentsSummaryKey } from "./use-documents";
import { useDriveAccessReview, useDriveAccessSwitch } from "./use-drive-access";
import { useGoogleDriveStatus } from "./use-google-drive";

type Answer = {
  data?: unknown;
  error?: unknown;
  response: { ok: boolean; status: number };
};
const ok = (data?: unknown): Answer => ({
  data,
  response: { ok: true, status: 200 },
});
const refused = (status: number, message: string, code?: string): Answer => ({
  error: { statusCode: status, message, code },
  response: { ok: false, status },
});
const offline = () => new TypeError("Failed to fetch");

const access = (over: Partial<DriveAccess> = {}): DriveAccess => ({
  state: "off",
  updating: false,
  folders_done: 0,
  folders_total: 0,
  checked_at: null,
  problem: null,
  problem_folder: null,
  refused: [],
  ...over,
});
const ON = access({
  state: "on",
  folders_done: 54,
  folders_total: 54,
  checked_at: "2027-01-02T12:00:00Z",
});

const reading = (done: number): DriveAccessReview => ({
  ready: false,
  folders_done: done,
  folders_total: 54,
  problem: null,
  seen: null,
  losing: [],
  getting: [],
  no_account: [],
});
const READY: DriveAccessReview = {
  ...reading(54),
  ready: true,
  seen: "seen-1",
  losing: [
    {
      kind: "member",
      user_id: "u-ana",
      role_id: null,
      role_name: null,
      address: "ana@example.com",
      every_folder: true,
      folders: [],
      view_only: [],
    },
  ],
};

const REVIEW = "/v1/google-drive/access/review";

const tell = vi.fn();
const onReview = vi.fn();
const onTurnedOn = vi.fn();
const api = { GET: vi.fn(), POST: vi.fn(), DELETE: vi.fn() };
/** What the server answers, by what is asked of it. */
const state = vi.hoisted(() => ({
  access: null as unknown,
  chatOnly: false,
  /** Each look at a review going on, in turn; the last one stands. */
  looks: [] as unknown[],
}));

const nextLook = () => {
  const look = state.looks.length > 1 ? state.looks.shift() : state.looks.at(0);
  if (look instanceof Error) throw look;
  return look as Answer;
};

function client() {
  return new QueryClient({
    defaultOptions: { queries: { retryDelay: 0 }, mutations: { retry: false } },
  });
}

function draw<Result>(hook: () => Result, queryClient = client()) {
  const view = renderHook(hook, {
    wrapper: createHookWrapper({ client: api, queryClient, chapterId: "c1" }),
  });
  return { ...view, queryClient };
}
/** Lets what was asked be answered, `ms` later. */
const pass = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    // The hook hears of an answer a tick after it came.
    await vi.advanceTimersByTimeAsync(1);
  });
const asked = (method: keyof typeof api, path: string) =>
  api[method].mock.calls.filter(([each]) => each === path).length;

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  state.access = access();
  state.chatOnly = false;
  state.looks = [];
  api.GET.mockImplementation(async (path: string) => {
    switch (path) {
      case "/v1/google-drive":
        return ok({
          available: true,
          service_account_email: "frapp@example.com",
          picker: null,
          connection: { syncing: false, last_synced_at: null },
          access: state.access,
        });
      case "/v1/chapters/current":
        return ok({ chat_only: state.chatOnly });
      case "/v1/members/roster":
        return ok([{ id: "m-1", user_id: "u-ana", display_name: "Ana Ortiz" }]);
      case REVIEW:
        return nextLook();
      default:
        throw new Error(`Nothing answers ${path}`);
    }
  });
});
afterEach(() => vi.useRealTimers());

describe("the switch (#6598)", () => {
  const drawSwitch = async () => {
    const view = draw(() => useDriveAccessSwitch({ tell, onReview }));
    await pass();
    return view;
  };

  it("opens the review, which starts Frapp reading the folders", async () => {
    const { result } = await drawSwitch();
    expect(result.current).toMatchObject({
      shown: true,
      on: false,
      warns: false,
      busy: false,
    });
    let answer: ((given: Answer) => void) | undefined;
    api.POST.mockReturnValue(
      new Promise<Answer>((resolve) => {
        answer = resolve;
      }),
    );
    act(() => result.current.flip());
    await pass();
    expect(result.current.busy).toBe(true);
    expect(onReview).not.toHaveBeenCalled();
    answer?.(ok(reading(0)));
    await pass();
    expect(api.POST).toHaveBeenCalledExactlyOnceWith(REVIEW, {
      signal: expect.any(AbortSignal),
    });
    expect(onReview).toHaveBeenCalledOnce();
    expect(result.current).toMatchObject({ on: false, busy: false });
    expect(tell).not.toHaveBeenCalled();
    expect(record.mock.calls).toEqual([
      ["drive-access", { action: "review", ok: true }],
    ]);
  });

  it("opens nothing once the officer has left the page", async () => {
    const { result, unmount } = await drawSwitch();
    let answer: ((given: Answer) => void) | undefined;
    api.POST.mockReturnValue(
      new Promise<Answer>((resolve) => {
        answer = resolve;
      }),
    );
    act(() => result.current.flip());
    await pass();
    unmount();
    answer?.(ok(reading(0)));
    await pass();
    expect(onReview).not.toHaveBeenCalled();
  });

  it("asks for Editor first, and goes on once Frapp is one", async () => {
    const { result } = await drawSwitch();
    api.POST.mockResolvedValue(
      refused(
        409,
        "In Google Drive, change frapp@example.com from Viewer to Editor.",
        "google_drive.make_editor",
      ),
    );
    act(() => result.current.flip());
    await pass();
    expect(result.current.askingForEditor).toBe(true);
    // Checked too soon: it still asks, and says nothing else.
    act(() => result.current.checkAgain());
    await pass();
    expect(result.current.askingForEditor).toBe(true);
    expect(tell).not.toHaveBeenCalled();
    expect(onReview).not.toHaveBeenCalled();

    api.POST.mockResolvedValue(ok(reading(0)));
    act(() => result.current.checkAgain());
    await pass();
    expect(result.current.askingForEditor).toBe(false);
    expect(onReview).toHaveBeenCalledOnce();
  });

  it("stops asking when it is closed", async () => {
    const { result } = await drawSwitch();
    api.POST.mockResolvedValue(refused(409, "", "google_drive.make_editor"));
    act(() => result.current.flip());
    await pass();
    act(() => result.current.stopAsking());
    expect(result.current.askingForEditor).toBe(false);
  });

  it("says another refusal in the server's words, with nothing to try again", async () => {
    const { result } = await drawSwitch();
    api.POST.mockResolvedValue(
      refused(
        409,
        "This folder is in a shared drive. Connect one in the chapter’s own Google Drive.",
        "google_drive.shared_drive",
      ),
    );
    act(() => result.current.flip());
    await pass();
    expect(tell.mock.calls).toEqual([
      [
        "Couldn't check access in Drive. This folder is in a shared drive. Connect one in the chapter’s own Google Drive.",
        "failed",
        undefined,
      ],
    ]);
    // A refusal is an answer, asked for once.
    expect(asked("POST", REVIEW)).toBe(1);
    expect(result.current.askingForEditor).toBe(false);
    expect(record.mock.calls).toEqual([
      ["drive-access", { action: "review", ok: false }],
    ]);
  });

  it("offers again when nothing answered, and goes on from there", async () => {
    const { result } = await drawSwitch();
    api.POST.mockRejectedValue(offline());
    act(() => result.current.flip());
    await pass(10);
    expect(asked("POST", REVIEW)).toBe(3);
    expect(tell).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^Couldn't check access in Drive\. /),
      "failed",
      expect.any(Function),
    );
    api.POST.mockResolvedValue(ok(reading(0)));
    act(() => tell.mock.calls[0]![2]());
    await pass();
    expect(onReview).toHaveBeenCalledOnce();
  });

  it("turns off at once, and says nobody's access changed", async () => {
    state.access = { ...ON, updating: true, problem: "make_editor" };
    const { result } = await drawSwitch();
    expect(result.current).toMatchObject({
      on: true,
      warns: true,
      line: "Make Frapp an Editor of the folder in Google Drive",
    });
    state.access = access();
    api.DELETE.mockResolvedValue(ok());
    act(() => result.current.flip());
    await pass();
    expect(api.DELETE).toHaveBeenCalledExactlyOnceWith(
      "/v1/google-drive/access",
    );
    expect(result.current).toMatchObject({
      on: false,
      warns: false,
      busy: false,
    });
    expect(tell.mock.calls).toEqual([
      ["Turned off. Nobody's access in Drive changed."],
    ]);
    expect(onReview).not.toHaveBeenCalled();
    expect(record.mock.calls).toEqual([
      ["drive-access", { action: "off", ok: true }],
    ]);
  });

  it("stays on when turning off failed, and offers again", async () => {
    state.access = ON;
    const { result } = await drawSwitch();
    api.DELETE.mockRejectedValueOnce(offline());
    act(() => result.current.flip());
    await pass();
    expect(result.current.on).toBe(true);
    expect(tell).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^Couldn't turn it off\. /),
      "failed",
      expect.any(Function),
    );
    api.DELETE.mockResolvedValue(ok());
    act(() => tell.mock.calls[0]![2]());
    await pass();
    expect(result.current.on).toBe(false);
  });

  it("is there for a chat only chapter to turn off, and not on", async () => {
    state.chatOnly = true;
    state.access = ON;
    const on = await drawSwitch();
    expect(on.result.current.shown).toBe(true);
    on.unmount();
    state.access = access();
    const off = await drawSwitch();
    expect(off.result.current.shown).toBe(false);
  });

  it("isn't there with no folder connected", async () => {
    state.access = null;
    const { result } = await drawSwitch();
    expect(result.current.shown).toBe(false);
  });
});

describe("the folder's status while access changes", () => {
  it("is read again every few seconds until every folder matches", async () => {
    state.access = access({ state: "on", updating: true, folders_total: 54 });
    const { result } = draw(() => ({
      status: useGoogleDriveStatus(),
      toggle: useDriveAccessSwitch({ tell, onReview }),
    }));
    await pass();
    expect(result.current.toggle.line).toBe(
      "Updating access · 0 of 54 folders",
    );
    await pass(4_000);
    expect(asked("GET", "/v1/google-drive")).toBe(2);
    state.access = ON;
    await pass(4_000);
    expect(result.current.toggle.line).toMatch(/^Checked /);
    await pass(60_000);
    expect(asked("GET", "/v1/google-drive")).toBe(3);
  });
});

describe("the review", () => {
  const drawReview = async () => {
    const view = draw(() => ({
      status: useGoogleDriveStatus(),
      review: useDriveAccessReview({ tell, onTurnedOn }),
    }));
    await pass();
    return view;
  };

  it("counts the folders while they are read, and stops asking when it is ready", async () => {
    api.POST.mockResolvedValue(ok(reading(0)));
    state.looks = [ok(reading(27)), ok(READY)];
    const { result } = await drawReview();
    expect(result.current.review).toMatchObject({
      failure: null,
      progress: { line: "0 of 54 folders", share: 0 },
      rows: null,
      turnOn: { ready: false },
    });
    await pass(2_000);
    expect(result.current.review.progress).toEqual({
      line: "27 of 54 folders",
      share: 0.5,
    });
    await pass(2_000);
    expect(result.current.review.turnOn.ready).toBe(true);
    expect(
      result.current.review.rows!.losing.map(({ title }) => title),
    ).toEqual(["Ana Ortiz"]);
    await pass(20_000);
    expect(asked("GET", REVIEW)).toBe(2);
    expect(asked("POST", REVIEW)).toBe(1);
  });

  it("stops on a problem and says it, and Try again starts over", async () => {
    api.POST.mockResolvedValue(ok(reading(0)));
    state.looks = [ok({ ...reading(27), problem: "no_access" })];
    const { result } = await drawReview();
    await pass(2_000);
    expect(result.current.review.failure).toEqual({
      reason: "Frapp can't see it in Google Drive",
    });
    await pass(20_000);
    expect(asked("GET", REVIEW)).toBe(1);

    act(() => result.current.review.retry());
    await pass();
    expect(asked("POST", REVIEW)).toBe(2);
    expect(result.current.review.failure).toBeNull();
  });

  it.each([
    [404, "There’s nothing to review."],
    [409, "Who can open the folders has changed. Look at the list again."],
  ])(
    "starts over by itself when the one it reads is gone (%i)",
    async (status, message) => {
      api.POST.mockResolvedValueOnce(ok(reading(0)));
      state.looks = [refused(status, message), ok(READY)];
      const { result } = await drawReview();
      api.POST.mockResolvedValueOnce(ok(reading(5)));
      await pass(2_000);
      expect(asked("POST", REVIEW)).toBe(2);
      expect(result.current.review).toMatchObject({
        failure: null,
        progress: { line: "5 of 54 folders" },
      });
      await pass(2_000);
      expect(result.current.review.turnOn.ready).toBe(true);
    },
  );

  it("says why it can't be read, and goes on from Try again", async () => {
    api.POST.mockResolvedValue(ok(reading(0)));
    state.looks = [offline(), offline(), offline(), ok(READY)];
    const { result } = await drawReview();
    await pass(2_010);
    expect(result.current.review.failure).not.toBeNull();
    await pass(20_000);
    expect(asked("GET", REVIEW)).toBe(3);
    act(() => result.current.review.retry());
    await pass();
    expect(result.current.review.failure).toBeNull();
    expect(result.current.review.turnOn.ready).toBe(true);
  });

  it("says a refusal in the server's words", async () => {
    const line =
      "Only someone who can see every folder can change who opens them in Drive.";
    api.POST.mockResolvedValue(refused(403, line));
    const { result } = await drawReview();
    expect(result.current.review.failure).toEqual({ reason: line });
    expect(asked("POST", REVIEW)).toBe(1);
  });

  it("can be searched once it is long", async () => {
    api.POST.mockResolvedValue(
      ok({
        ...READY,
        losing: Array.from({ length: 21 }, (_, at) => ({
          ...READY.losing[0],
          kind: "account",
          user_id: null,
          address: `kai${at}@example.com`,
        })),
      }),
    );
    const { result } = await drawReview();
    act(() => result.current.review.search!.setQuery("kai20"));
    expect(
      result.current.review.rows!.losing.map(({ title }) => title),
    ).toEqual(["kai20@example.com"]);
    // Still there, to clear it.
    expect(result.current.review.search?.query).toBe("kai20");
  });

  it("shows everyone again once the list is too short to search", async () => {
    const many = Array.from({ length: 21 }, (_, at) => ({
      ...READY.losing[0],
      kind: "account",
      user_id: null,
      address: `kai${at}@example.com`,
    }));
    api.POST.mockResolvedValueOnce(ok({ ...READY, losing: many }));
    const { result } = await drawReview();
    act(() => result.current.review.search!.setQuery("kai20"));
    api.POST.mockResolvedValueOnce(ok(READY));
    act(() => result.current.review.retry());
    await pass();
    expect(result.current.review.search).toBeNull();
    expect(
      result.current.review.rows!.losing.map(({ title }) => title),
    ).toEqual(["Ana Ortiz"]);
  });

  const ready = async () => {
    api.POST.mockResolvedValue(ok(READY));
    const view = await drawReview();
    expect(view.result.current.review.search).toBeNull();
    api.POST.mockClear();
    return view;
  };

  it("moves nobody who left before it answered, and still says it is on", async () => {
    const { result, unmount } = await ready();
    let answer: ((given: Answer) => void) | undefined;
    api.POST.mockReturnValue(
      new Promise<Answer>((resolve) => {
        answer = resolve;
      }),
    );
    act(() => result.current.review.turnOn.press());
    await pass();
    unmount();
    answer?.(ok(ON));
    await pass();
    expect(tell.mock.calls).toEqual([["Access in Drive follows Frapp"]]);
    expect(onTurnedOn).not.toHaveBeenCalled();
  });

  it("turns on with what was seen, keeps the new status, and goes back", async () => {
    const { result, queryClient } = await ready();
    // Resources reads from it whether a file's folder is followed.
    queryClient.setQueryData(documentsSummaryKey("c1"), {});
    const updating = access({
      state: "on",
      updating: true,
      folders_total: 54,
    });
    api.POST.mockResolvedValue(ok(updating));
    act(() => result.current.review.turnOn.press());
    await pass();
    expect(api.POST).toHaveBeenCalledExactlyOnceWith(
      "/v1/google-drive/access",
      { body: { seen: "seen-1" } },
    );
    expect(result.current.status.data?.access).toEqual(updating);
    expect(asked("GET", "/v1/google-drive")).toBe(1);
    expect(tell.mock.calls).toEqual([["Access in Drive follows Frapp"]]);
    expect(onTurnedOn).toHaveBeenCalledOnce();
    expect(
      queryClient.getQueryState(documentsSummaryKey("c1"))?.isInvalidated,
    ).toBe(true);
    expect(record.mock.calls).toEqual([
      ["drive-access", { action: "on", ok: true }],
    ]);
  });

  it("goes straight back when it is on already, and asks for nothing", async () => {
    state.access = ON;
    await drawReview();
    expect(onTurnedOn).toHaveBeenCalledTimes(1);
    expect(asked("POST", REVIEW)).toBe(0);
  });

  it("goes back from Try again when someone else turned it on meanwhile", async () => {
    api.POST.mockResolvedValue(
      refused(409, "Access in Drive already follows Frapp."),
    );
    const { result } = await drawReview();
    expect(result.current.review.failure).toEqual({
      reason: "Access in Drive already follows Frapp.",
    });
    expect(onTurnedOn).not.toHaveBeenCalled();

    state.access = ON;
    act(() => result.current.review.retry());
    await pass();
    expect(onTurnedOn).toHaveBeenCalledTimes(1);
  });

  it("reads the list again when someone else would lose access by now", async () => {
    const { result } = await ready();
    api.POST.mockImplementation(async (path: string) =>
      path === REVIEW
        ? ok({ ...READY, seen: "seen-2", losing: [] })
        : refused(
            409,
            "Who can open the folders has changed. Look at the list again.",
            "google_drive.access_changed",
          ),
    );
    act(() => result.current.review.turnOn.press());
    await pass();
    expect(tell.mock.calls).toEqual([
      ["Access has changed. Look at the list again."],
    ]);
    expect(result.current.review.rows!.losing).toEqual([]);
    expect(onTurnedOn).not.toHaveBeenCalled();
    expect(result.current.status.data?.access?.state).toBe("off");

    act(() => result.current.review.turnOn.press());
    await pass();
    expect(api.POST).toHaveBeenCalledWith("/v1/google-drive/access", {
      body: { seen: "seen-2" },
    });
  });

  it("offers again when turning on got no answer", async () => {
    const { result } = await ready();
    api.POST.mockRejectedValueOnce(offline());
    act(() => result.current.review.turnOn.press());
    await pass();
    expect(tell).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^Couldn't turn it on\. /),
      "failed",
      expect.any(Function),
    );
    expect(onTurnedOn).not.toHaveBeenCalled();
    api.POST.mockResolvedValue(ok(ON));
    act(() => tell.mock.calls[0]![2]());
    await pass();
    expect(onTurnedOn).toHaveBeenCalledOnce();
  });
});
