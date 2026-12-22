// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Read<T> = {
  data: T | undefined;
  isError: boolean;
  isFetching: boolean;
  error: unknown;
  refetch: () => Promise<unknown>;
};
const read = <T,>(data: T | undefined, isError = false): Read<T> => ({
  data,
  isError,
  isFetching: false,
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
  welcomeBack: "not-due" as "deciding" | "due" | "not-due",
  createdAt: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ replace: state.routerReplace }),
}));
vi.mock("@repo/hooks", async () => {
  const gate = await vi.importActual<typeof import("@repo/hooks/app-gate")>(
    "@repo/hooks/app-gate",
  );
  const steps = await vi.importActual<typeof import("@repo/hooks/join-steps")>(
    "@repo/hooks/join-steps",
  );
  return {
    ...gate,
    NAME_ONLY_PARAM: steps.NAME_ONLY_PARAM,
    NAME_ONLY_VALUE: steps.NAME_ONLY_VALUE,
    useCurrentUser: () => state.me,
    useAccessibleChapters: () => state.chapters,
    useLegalAcceptance: () => state.legal,
    useMyPermissions: () => state.permissions,
    useCurrentChapter: () => state.current,
  };
});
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
vi.mock("./terms-page", () => ({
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
vi.mock("./choose-chapter-page", () => ({
  ChooseChapterPage: ({ memberships }: { memberships: unknown[] }) => (
    <p>{`choose among ${memberships.length}`}</p>
  ),
}));

vi.mock("../shell/app-frame", () => ({
  AppFrame: () => <p>the empty frame</p>,
}));
vi.mock("../onboarding/welcome-back/use-welcome-back-gate", () => ({
  useWelcomeBackGate: (createdAt: unknown) => {
    state.createdAt.push(createdAt);
    return state.welcomeBack;
  },
}));
vi.mock("../onboarding/welcome-back/welcome-back-page", () => ({
  WelcomeBackPage: () => <p>Welcome back</p>,
}));

import { AppGate } from "./app-gate";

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
  state.welcomeBack = "not-due";
  state.createdAt = [];
}

const PAGE = "a page of the new Frapp";
const drawGate = () =>
  render(
    <AppGate>
      <p>{PAGE}</p>
    </AppGate>,
  );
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

  it("sends a set-up member who never confirmed their real name to Your room alone (#8209)", () => {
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

  it("opens a member's only chapter for them, without asking", async () => {
    state.activeChapterId = null;
    state.permissions = read(undefined);
    drawGate();
    expect(pageShows()).toBe(false);
    expect(screen.queryByText(/choose among/)).toBeNull();
    await waitFor(() => expect(state.selectChapter).toHaveBeenCalledWith("c1"));
  });

  it("offers the one chapter to press when opening it failed, never a blank window", async () => {
    state.activeChapterId = null;
    state.permissions = read(undefined);
    state.selectChapter.mockResolvedValueOnce(false);
    drawGate();
    expect(await screen.findByText("choose among 1")).toBeTruthy();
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
    expect(screen.getByText("choose among 2")).toBeTruthy();
    expect(state.selectChapter).not.toHaveBeenCalled();
    expect(pageShows()).toBe(false);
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
    expect(screen.queryByText(/choose among/)).toBeNull();
    expect(frameShows()).toBe(true);
  });

  it("says a read failed, and offers to try again, when there is nothing to go on", () => {
    state.legal = read(undefined, true);
    drawGate();
    expect(pageShows()).toBe(false);
    expect(screen.getByText("Frapp didn't load")).toBeTruthy();
    screen.getByRole("button", { name: "Try again" }).click();
    expect((state.legal as Read<unknown>).refetch).toHaveBeenCalled();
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

  it("draws Welcome back in place of the page in a browser that never held the account (#6564)", () => {
    state.welcomeBack = "due";
    drawGate();
    expect(pageShows()).toBe(false);
    expect(screen.getByText("Welcome back")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it("holds while Welcome back is still being decided (#6564)", () => {
    state.welcomeBack = "deciding";
    drawGate();
    expect(pageShows()).toBe(false);
    expect(frameShows()).toBe(true);
  });

  it("asks Welcome back about the chapter being opened (#6564)", () => {
    state.chapters = read([
      { ...member, chapter: { created_at: "2024-01-01T00:00:00Z" } },
    ]);
    drawGate();
    expect(state.createdAt.at(-1)).toBe("2024-01-01T00:00:00Z");
  });

  it("sends a member who hasn't finished joining to joining's welcome, not Welcome back (#6564)", () => {
    state.chapters = read([
      { chapter_id: "c1", has_completed_onboarding: false },
    ]);
    state.welcomeBack = "due";
    drawGate();
    expect(screen.queryByText("Welcome back")).toBeNull();
    expect(replace).toHaveBeenCalledWith("/welcome");
  });

  it("asks which chapter before Welcome back (#6564)", () => {
    state.chapters = read([member, { ...member, chapter_id: "c2" }]);
    state.activeChapterId = null;
    state.welcomeBack = "due";
    drawGate();
    expect(screen.getByText("choose among 2")).toBeTruthy();
  });
});
