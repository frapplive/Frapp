// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Read<T> = {
  data: T | undefined;
  isError: boolean;
  isFetching: boolean;
  fetchStatus: "fetching" | "paused" | "idle";
  error: unknown;
  refetch: () => Promise<unknown>;
};
const read = <T,>(data: T | undefined, isError = false): Read<T> => ({
  data,
  isError,
  isFetching: false,
  fetchStatus: "idle",
  // A request that got no answer: the failure a retry can fix.
  error: isError ? { statusCode: 503, message: "down" } : null,
  refetch: vi.fn(async () => undefined),
});

const state = vi.hoisted(() => ({
  pathname: "/messages",
  activeChapterId: "c1" as string | null,
  hasHydrated: true,
  previewing: false,
  chapters: undefined as unknown,
  legal: undefined as unknown,
  permissions: undefined as unknown,
  current: undefined as unknown,
  me: undefined as unknown,
  selectChapter: vi.fn<(id: string) => Promise<boolean>>(async () => true),
  routerReplace: vi.fn(),
  kept: null as unknown,
  keepOpen: vi.fn(),
  forget: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ replace: state.routerReplace }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@repo/hooks", async () => {
  const gate = await vi.importActual<typeof import("@repo/hooks/app-gate")>(
    "@repo/hooks/app-gate",
  );
  const steps = await vi.importActual<typeof import("@repo/hooks/join-steps")>(
    "@repo/hooks/join-steps",
  );
  const only = await vi.importActual<
    typeof import("@repo/hooks/use-only-chapter")
  >("@repo/hooks/use-only-chapter");
  return {
    ...gate,
    ...only,
    NAME_ONLY_PARAM: steps.NAME_ONLY_PARAM,
    NAME_ONLY_VALUE: steps.NAME_ONLY_VALUE,
    useCurrentUser: () => state.me,
    useAccessibleChapters: () => state.chapters,
    useLegalAcceptance: () => state.legal,
    useMyPermissions: () => state.permissions,
    useCurrentChapter: () => state.current,
  };
});
vi.mock("@repo/hooks/kept-shell", () => ({ useKeptShell: () => state.kept }));
const keptCopy = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/shell-cache/use-kept-copy", () => ({
  useKeptCopy: () =>
    (keptCopy.value ??= { keepOpen: state.keepOpen, forget: state.forget }),
}));
const signingOutHere = vi.hoisted(() => vi.fn(() => false));
vi.mock("@/lib/auth/session", () => ({ signingOutHere }));
vi.mock("@/lib/auth/select-chapter", () => ({
  useSelectChapter: () => state.selectChapter,
}));
vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: (
    pick: (s: {
      activeChapterId: string | null;
      hasHydrated: boolean;
    }) => unknown,
  ) =>
    pick({
      activeChapterId: state.activeChapterId,
      hasHydrated: state.hasHydrated,
    }),
}));
vi.mock("@/lib/stores/role-preview-store", () => ({
  useRolePreviewStore: (pick: (s: { preview: unknown }) => unknown) =>
    pick({ preview: state.previewing ? {} : null }),
}));
// Each page the gate draws has its own spec; here only which one shows.
vi.mock("../start/gate/terms-page", () => ({
  TermsPage: () => <p>the Terms page</p>,
}));
vi.mock("./no-access-page", () => ({
  NoAccessPage: ({
    checking,
    onCheckAgain,
  }: {
    checking: boolean;
    onCheckAgain: () => void;
  }) => (
    <button type="button" onClick={onCheckAgain}>
      {checking ? "checking" : "No access yet"}
    </button>
  ),
}));
vi.mock("../start/gate/chapters-page", () => ({
  ChaptersPage: () => <p>your chapters</p>,
}));

vi.mock("../shell/app-frame", () => ({
  AppFrame: ({ card }: { card?: ReactNode }) => (
    <>
      <p>the empty frame</p>
      {card}
    </>
  ),
}));

import {
  accessHold,
  accessHoldFor,
  endAccessHold,
} from "@repo/hooks/access-hold";
import { onlineManager } from "@tanstack/react-query";
import { GATE_RETRY_MS, useGateOpen } from "@repo/hooks/kept-gate";
import type { KeptShell } from "@repo/hooks/kept-shell";
import { setRecorder } from "@repo/observability/identified-posthog";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import { MoveTiming } from "../shell/content-marker";
import { AppGate } from "./app-gate";

/** What a device keeps for a member it opened the app for before (#8691). */
const KEPT: KeptShell = {
  open: true,
  me: null,
  permissions: ["members:view"],
  chapter: { name: "Alpha", kind: "chapter" },
  tasks: null,
  home: null,
  documents: null,
  stars: null,
  albums: null,
  lastMeeting: null,
  events: null,
  roleIds: null,
  categories: null,
  arrangement: null,
  ai: null,
};

const member = { chapter_id: "c1", has_completed_onboarding: true };

/** A member of one chapter who owes nothing. */
function settle() {
  state.pathname = "/messages";
  state.activeChapterId = "c1";
  state.hasHydrated = true;
  state.previewing = false;
  state.chapters = read([member]);
  state.legal = read({ required: false });
  state.permissions = read({ permissions: ["members:view"] });
  state.current = read({ kind: "chapter" });
  state.me = read({ id: "u1", name_confirmed_at: "2026-12-17T12:00:00Z" });
  state.kept = null;
}

const PAGE = "a page of the new Frapp";
const gate = () => (
  <AppGate>
    <p>{PAGE}</p>
  </AppGate>
);
const drawGate = () => render(gate());
const pageShows = () => screen.queryByText(PAGE) !== null;
const frameShows = () => screen.queryByText("the empty frame") !== null;

/**
 * The acceptance line this gate exists for (#6447): an account that hasn't
 * agreed to the current Terms, or has no access, sees no page of the new
 * tree, and the welcome runs for a member who never finished joining.
 */
describe("AppGate", () => {
  const replace = vi.fn();

  beforeEach(() => {
    settle();
    replace.mockReset();
    state.routerReplace.mockReset();
    state.selectChapter.mockClear();
    vi.stubGlobal("location", { ...window.location, replace });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("draws the page for a member who owes nothing", () => {
    drawGate();
    expect(pageShows()).toBe(true);
    expect(replace).not.toHaveBeenCalled();
  });

  it.each([
    ["the chapters read", () => (state.chapters = read(undefined))],
    ["the Terms read", () => (state.legal = read(undefined))],
    ["the permissions read", () => (state.permissions = read(undefined))],
  ])("draws only the empty frame while %s has not answered", (_name, hold) => {
    hold();
    drawGate();
    expect(pageShows()).toBe(false);
    expect(frameShows()).toBe(true);
    expect(replace).not.toHaveBeenCalled();
  });

  describe("an address that names its space (#8757)", () => {
    const council = { chapter_id: "c2", has_completed_onboarding: true };
    const at = (search: string) => {
      const href = `http://localhost/members${search}`;
      vi.stubGlobal("location", { href, search, replace });
    };
    const stripped = vi.fn();
    beforeEach(() => {
      stripped.mockReset();
      vi.stubGlobal("history", { replaceState: stripped });
    });

    it("opens that space on the same page, drawing none of the one left", async () => {
      state.chapters = read([member, council]);
      at("?tab=invited&space=c2");
      drawGate();
      expect(pageShows()).toBe(false);
      expect(state.selectChapter).toHaveBeenCalledWith("c2");
      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith("/members?tab=invited"),
      );
      expect(pageShows()).toBe(false);
    });

    it.each([
      ["is open already", "c1"],
      ["the account isn't in", "c9"],
    ])("only comes off the address when it %s", (_name, space) => {
      state.chapters = read([member, council]);
      at(`?tab=invited&space=${space}`);
      drawGate();
      expect(state.selectChapter).not.toHaveBeenCalled();
      expect(stripped).toHaveBeenCalledWith(null, "", "/members?tab=invited");
      expect(pageShows()).toBe(true);
    });

    it("stays in the open space when the other won't open", async () => {
      state.chapters = read([member, council]);
      state.selectChapter.mockResolvedValueOnce(false);
      at("?space=c2");
      drawGate();
      await waitFor(() => expect(pageShows()).toBe(true));
      expect(replace).not.toHaveBeenCalled();
    });
  });

  it("puts the Terms in front of an account that has not agreed, and no page", () => {
    state.legal = read({ required: true });
    drawGate();
    expect(screen.getByText("the Terms page")).toBeTruthy();
    expect(pageShows()).toBe(false);
  });

  // Drawn in place, as the phone's gate draws it (#6459): Check again reads
  // the permissions again, and the page opens once they grant something.
  it("puts the no-access page in front of a member with no access, and no page", () => {
    state.permissions = read({ permissions: [] });
    const view = drawGate();
    expect(pageShows()).toBe(false);
    expect(replace).not.toHaveBeenCalled();
    screen.getByRole("button", { name: "No access yet" }).click();
    expect((state.permissions as Read<unknown>).refetch).toHaveBeenCalledTimes(
      1,
    );
    state.permissions = read({ permissions: ["members:view"] });
    view.rerender(
      <AppGate>
        <p>{PAGE}</p>
      </AppGate>,
    );
    expect(pageShows()).toBe(true);
  });

  it("does not lock out an officer looking at the app as a role", () => {
    state.permissions = read({ permissions: [] });
    state.previewing = true;
    drawGate();
    expect(pageShows()).toBe(true);
  });

  it("sends a member who never finished joining to the welcome, with nothing of the app on screen", () => {
    state.chapters = read([
      { chapter_id: "c1", has_completed_onboarding: false },
    ]);
    const view = drawGate();
    expect(view.container.textContent).toBe("");
    expect(replace).toHaveBeenCalledWith("/welcome");
  });

  it("sends a set-up member who never confirmed their real name to the name step alone (#8209)", () => {
    state.me = read({ id: "u1", name_confirmed_at: null });
    drawGate();
    expect(pageShows()).toBe(false);
    expect(replace).toHaveBeenCalledWith("/welcome?only=name");
  });

  it("holds until the account read answers, and lets a failed one through (#8209)", () => {
    state.me = read(undefined);
    drawGate();
    expect(pageShows()).toBe(false);
    expect(frameShows()).toBe(true);
    state.me = read(undefined, true);
    drawGate();
    expect(pageShows()).toBe(true);
    expect(replace).not.toHaveBeenCalled();
  });

  it("leaves Settings alone while the welcome is owed, as today", () => {
    state.chapters = read([
      { chapter_id: "c1", has_completed_onboarding: false },
    ]);
    state.pathname = "/settings";
    drawGate();
    expect(pageShows()).toBe(true);
    expect(replace).not.toHaveBeenCalled();
  });

  it("sends an account in no chapter to join one", () => {
    state.chapters = read([]);
    drawGate();
    expect(pageShows()).toBe(false);
    expect(replace).toHaveBeenCalledWith("/join");
  });

  it("waits for a list of none that is being read again: they may have just got one", () => {
    state.chapters = { ...read([]), fetchStatus: "fetching" };
    drawGate();
    expect(pageShows()).toBe(false);
    expect(replace).not.toHaveBeenCalled();
  });

  it("opens a member's only chapter for them, without asking", async () => {
    state.activeChapterId = null;
    state.permissions = read(undefined);
    drawGate();
    expect(pageShows()).toBe(false);
    expect(screen.queryByText("your chapters")).toBeNull();
    await waitFor(() => expect(state.selectChapter).toHaveBeenCalledWith("c1"));
  });

  it("offers the one chapter to press when opening it failed, never a blank window", async () => {
    state.activeChapterId = null;
    state.permissions = read(undefined);
    state.selectChapter.mockResolvedValueOnce(false);
    drawGate();
    expect(await screen.findByText("your chapters")).toBeTruthy();
    expect(state.selectChapter).toHaveBeenCalledTimes(1);
    expect(pageShows()).toBe(false);
  });

  it("asks which chapter when several are joined and none is chosen", () => {
    state.activeChapterId = null;
    state.permissions = read(undefined);
    state.chapters = read([
      member,
      { chapter_id: "c2", has_completed_onboarding: true },
    ]);
    drawGate();
    expect(screen.getByText("your chapters")).toBeTruthy();
    expect(state.selectChapter).not.toHaveBeenCalled();
    expect(pageShows()).toBe(false);
  });

  it("keeps the chosen chapter's door up until the app behind it can draw", () => {
    state.activeChapterId = null;
    state.permissions = read(undefined);
    state.chapters = read([
      member,
      { chapter_id: "c2", has_completed_onboarding: true },
    ]);
    const { rerender } = drawGate();
    // Chosen, and its own reads are out.
    state.activeChapterId = "c2";
    rerender(gate());
    expect(screen.getByText("your chapters")).toBeTruthy();
    expect(frameShows()).toBe(false);
    state.permissions = read({ permissions: ["members:view"] });
    rerender(gate());
    expect(screen.queryByText("your chapters")).toBeNull();
    expect(pageShows()).toBe(true);
    // Any later wait is the app's own.
    state.permissions = read(undefined);
    rerender(gate());
    expect(screen.queryByText("your chapters")).toBeNull();
  });

  it("goes from the Terms to the chapters", () => {
    state.activeChapterId = null;
    state.permissions = read(undefined);
    state.legal = read({ required: true });
    state.chapters = read([
      member,
      { chapter_id: "c2", has_completed_onboarding: true },
    ]);
    const { rerender } = drawGate();
    expect(screen.getByText("the Terms page")).toBeTruthy();
    state.legal = read({ required: false });
    rerender(gate());
    expect(screen.getByText("your chapters")).toBeTruthy();
  });

  it("waits for the kept chapter to be read before asking", () => {
    state.activeChapterId = null;
    state.hasHydrated = false;
    state.permissions = read(undefined);
    state.chapters = read([
      member,
      { chapter_id: "c2", has_completed_onboarding: true },
    ]);
    drawGate();
    expect(screen.queryByText("your chapters")).toBeNull();
    expect(frameShows()).toBe(true);
  });

  it("says a read failed, and offers to try again, when there is nothing to go on", () => {
    state.legal = read(undefined, true);
    drawGate();
    expect(pageShows()).toBe(false);
    expect(screen.getByText("Frapp didn't load")).toBeTruthy();
    // In the app's frame, whose sidebar stays (Paul, 2026-12-25).
    expect(frameShows()).toBe(true);
    screen.getByRole("button", { name: "Try again" }).click();
    expect((state.legal as Read<unknown>).refetch).toHaveBeenCalled();
  });

  it("holds, with nothing said to have failed, while this tab signs out", () => {
    // The local session goes first, so the reads fail before the page leaves.
    signingOutHere.mockReturnValue(true);
    state.legal = read(undefined, true);
    const view = drawGate();
    expect(frameShows()).toBe(true);
    expect(screen.queryByText("Frapp didn't load")).toBeNull();
    // Until the session goes, the app stays as it was.
    state.legal = read({ required: false });
    view.rerender(gate());
    expect(pageShows()).toBe(true);
    signingOutHere.mockReturnValue(false);
  });

  it("keeps saying it while the read is asked again, and opens once it answers", () => {
    state.legal = read(undefined, true);
    const view = drawGate();
    state.legal = { ...read(undefined), isFetching: true };
    view.rerender(gate());
    expect(screen.getByText("Frapp didn't load")).toBeTruthy();
    state.legal = read({ required: false });
    view.rerender(gate());
    expect(screen.queryByText("Frapp didn't load")).toBeNull();
    expect(pageShows()).toBe(true);
  });

  it("asks a failed read again by itself", () => {
    vi.useFakeTimers();
    state.legal = read(undefined, true);
    drawGate();
    vi.advanceTimersByTime(GATE_RETRY_MS);
    expect((state.legal as Read<unknown>).refetch).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("says there is no connection when a read can't even be sent", () => {
    onlineManager.setOnline(false);
    state.permissions = { ...read(undefined), fetchStatus: "paused" };
    drawGate();
    expect(screen.getByText("No connection.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    onlineManager.setOnline(true);
  });

  it("keeps the page up through a refetch that fails", () => {
    state.legal = { ...read({ required: false }), isError: true };
    drawGate();
    expect(pageShows()).toBe(true);
  });

  it("turns a council away from a page its space does not serve, inside the app", () => {
    state.current = read({ kind: "council" });
    state.pathname = "/events";
    drawGate();
    expect(pageShows()).toBe(false);
    expect(state.routerReplace).toHaveBeenCalledWith("/messages");
    expect(replace).not.toHaveBeenCalled();
  });

  it("opens a council's Chapters for a council, and sends a chapter home from it (#7695)", () => {
    state.current = read({ kind: "council" });
    state.pathname = "/chapters";
    const view = drawGate();
    expect(pageShows()).toBe(true);
    view.unmount();

    state.current = read({ kind: "chapter" });
    drawGate();
    expect(pageShows()).toBe(false);
    expect(state.routerReplace).toHaveBeenCalledWith("/messages");
  });
});

/** They sit outside the shell, whose marker would tell them. */
describe("the pages the gate draws in place of the app", () => {
  beforeEach(async () => {
    settle();
    // The gate asks for one frame at a time, and an earlier test's may still
    // be on its way in real time, which this one's clock never reaches.
    await new Promise((drawn) => requestAnimationFrame(drawn));
    vi.useFakeTimers();
  });
  afterEach(() => {
    setRecorder(null);
    vi.useRealTimers();
  });
  const two = [member, { ...member, chapter_id: "c2" }];

  it.each([
    ["terms", () => (state.legal = read({ required: true }))],
    ["no-access", () => (state.permissions = read({ permissions: [] }))],
    [
      "choose-chapter",
      () => {
        state.chapters = read(two);
        state.activeChapterId = null;
      },
    ],
  ])("%s is the screen a start that meets it opened", async (name, meet) => {
    meet();
    const { rows } = recordRows();
    drawGate();
    await vi.advanceTimersByTimeAsync(100);
    expect(await rows()).toMatchObject([
      { kind: "screen", name, outcome: "ok", facts: { start: "cold" } },
    ]);
  });

  it("the app opened once the Terms are agreed to is a move of its own, not the start", async () => {
    const app = () => (
      <AppGate>
        <MoveTiming />
      </AppGate>
    );
    state.legal = read({ required: true });
    const { rows } = recordRows();
    const view = render(app());
    await vi.advanceTimersByTimeAsync(30_000);
    document.dispatchEvent(new Event("pointerdown"));
    await vi.advanceTimersByTimeAsync(300);
    state.legal = read({ required: false });
    view.rerender(app());
    await vi.advanceTimersByTimeAsync(100);
    const [terms, messages, ...more] = await rows();
    expect(terms).toMatchObject({ name: "terms", facts: { start: "cold" } });
    expect(messages).toMatchObject({ name: "messages", outcome: "ok" });
    expect(messages!.facts?.start).toBeUndefined();
    // From the press that agreed.
    expect(messages!.ms).toBeGreaterThanOrEqual(300);
    expect(messages!.ms).toBeLessThan(1_000);
    expect(more).toEqual([]);
  });
});

/**
 * A returning member's own app while the check is out (#8691; Paul,
 * 2026-12-22): "Nothing new loads until the check passes", and someone who has
 * lost the chapter has the copy deleted.
 */
describe("AppGate drawing from the kept copy", () => {
  const gate = () => (
    <AppGate>
      <Page />
    </AppGate>
  );
  function Page() {
    return <p>{useGateOpen() ? "checked page" : "kept page"}</p>;
  }
  const shows = (text: string) => screen.queryByText(text) !== null;
  const held = () => accessHold() !== null;

  beforeEach(() => {
    settle();
    endAccessHold(true);
    state.kept = KEPT;
    state.permissions = read(undefined);
    state.keepOpen.mockReset();
    state.forget.mockReset();
    vi.stubGlobal("location", { ...window.location, replace: vi.fn() });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("draws the app from the copy, holding every other read, then opens it in place", () => {
    const view = render(gate());
    expect(shows("kept page")).toBe(true);
    expect(held()).toBe(true);
    expect(accessHoldFor("/v1/users/me/permissions")).toBeNull();
    const drawn = screen.getByText("kept page");

    state.permissions = read({ permissions: ["members:view"] });
    view.rerender(gate());
    expect(shows("checked page")).toBe(true);
    expect(held()).toBe(false);
    // The same page, not a second one: nothing on it starts over.
    expect(screen.getByText("checked page")).toBe(drawn);
    expect(state.keepOpen).toHaveBeenLastCalledWith(true);
    expect(state.forget).not.toHaveBeenCalled();
  });

  it.each([
    ["nothing kept", () => (state.kept = null)],
    [
      "a last visit that never opened",
      () => (state.kept = { ...KEPT, open: false }),
    ],
    ["an officer viewing as a role", () => (state.previewing = true)],
    [
      "a page the kept space doesn't serve",
      () => {
        state.current = read(undefined);
        state.kept = { ...KEPT, chapter: { name: "C", kind: "council" } };
        state.pathname = "/events";
      },
    ],
  ])("draws the empty frame for %s", (_name, arrange) => {
    arrange();
    render(gate());
    expect(frameShows()).toBe(true);
    expect(held()).toBe(false);
  });

  it("deletes the copy and stops drawing it for a member with no access left", () => {
    const view = render(gate());
    expect(shows("kept page")).toBe(true);
    state.permissions = read({ permissions: [] });
    view.rerender(gate());
    expect(shows("kept page")).toBe(false);
    expect(shows("No access yet")).toBe(true);
    expect(state.forget).toHaveBeenCalledTimes(1);
    expect(state.keepOpen).toHaveBeenLastCalledWith(false);
  });

  it("deletes the copy as soon as the memberships leave the chapter out", () => {
    const view = render(gate());
    state.chapters = read([{ ...member, chapter_id: "c2" }]);
    view.rerender(gate());
    expect(shows("kept page")).toBe(false);
    expect(state.forget).toHaveBeenCalledTimes(1);
  });

  it("deletes the copy when the chapter refuses the member", () => {
    const view = render(gate());
    state.permissions = {
      ...read(undefined, true),
      error: { statusCode: 403, message: "no" },
    };
    view.rerender(gate());
    expect(shows("kept page")).toBe(false);
    expect(state.forget).toHaveBeenCalledTimes(1);
  });

  it("keeps the app up, and the copy, when the check itself fails", () => {
    const view = render(gate());
    state.permissions = read(undefined, true);
    view.rerender(gate());
    expect(shows("kept page")).toBe(true);
    expect(shows("Frapp didn't load")).toBe(false);
    expect(held()).toBe(true);
    expect(state.forget).not.toHaveBeenCalled();
    expect(state.keepOpen).not.toHaveBeenCalled();
  });

  it("fails what waited when the member may not come in", async () => {
    const view = render(gate());
    const waiting = accessHold();
    state.permissions = read({ permissions: [] });
    view.rerender(gate());
    await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
  });

  it("draws the copy once a load: a later hold is the empty frame", () => {
    const view = render(gate());
    state.permissions = read({ permissions: ["members:view"] });
    view.rerender(gate());
    state.permissions = read(undefined);
    view.rerender(gate());
    expect(frameShows()).toBe(true);
    expect(held()).toBe(false);
  });
});
