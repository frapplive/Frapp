import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POSSIBLE_EXISTING_MEMBER_CODE } from "@repo/validation";
import type { InviteDetails } from "./invite-card";
import type { House } from "./use-house";
import { useInviteJoin, type InviteJoinApp } from "./use-invite-join";

/** #8792. People are made up: Northfield, at State University. */

const hooks = vi.hoisted(() => ({
  redeem: vi.fn(),
  activeChapter: null as string | null,
  house: undefined as unknown,
  houseAsked: vi.fn(),
}));
vi.mock("./use-invites", () => ({
  useRedeemInvite: () => ({ mutateAsync: hooks.redeem }),
}));
vi.mock("./use-frapp-client", () => ({
  useActiveChapterId: () => hooks.activeChapter,
}));
vi.mock("./use-house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: (options: { enabled: boolean }) => {
    hooks.houseAsked(options.enabled);
    return { data: hooks.house };
  },
}));

const RECENT = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
const room = (id: string) => ({
  id,
  initials: "AB",
  avatar_url: null,
  pledge_class_id: "f26",
  joined_at: RECENT,
});
function card(over: Partial<InviteDetails> = {}): InviteDetails {
  return {
    chapter_id: "ch1",
    chapter_name: "Northfield",
    state: "live",
    sharer: null,
    house: {
      classes: [{ id: "f26", name: "Fall 2026" }],
      members: [room("m1"), room("m2")],
      invited_pending: 2,
    },
    ...over,
  } as InviteDetails;
}
const OWN_HOUSE = {
  viewer_member_id: "m1",
  classes: [],
  members: [room("m1"), room("m2"), room("m3")],
  invited_pending: 0,
} as unknown as House;

/** Everything the app did, in the order it did it. */
let did: string[];
let app: InviteJoinApp;
const details = {
  data: card() as InviteDetails | undefined,
  isError: false,
  refetch: vi.fn(),
};

const notes = (name: string) => () => void did.push(name);

beforeEach(() => {
  vi.useFakeTimers();
  did = [];
  details.data = card();
  details.isError = false;
  details.refetch.mockReset();
  hooks.redeem.mockReset().mockImplementation(async () => {
    did.push("redeem");
    return { chapterId: "ch1" };
  });
  hooks.activeChapter = null;
  hooks.house = undefined;
  hooks.houseAsked.mockReset();
  app = {
    token: "tok-1",
    details,
    memberships: [],
    membershipsPending: false,
    signedIn: true,
    isOffline: false,
    record: vi.fn((step) => void did.push(`record ${step.step}`)),
    arrivedThen: () => null,
    mark: {
      clear: vi.fn(notes("clear")),
      take: vi.fn(() => {
        did.push("take");
        return true;
      }),
    },
    onAskReturn: notes("ask"),
    selectChapter: async (id) => void did.push(`select ${id}`),
    onDone: notes("done"),
    onJoined: notes("joined"),
    goHome: notes("home"),
    goToRoom: notes("room"),
    arrivedBeat: 1800,
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const open = (over: Partial<InviteJoinApp> = {}) => {
  Object.assign(app, over);
  return renderHook((props: InviteJoinApp) => useInviteJoin(props), {
    initialProps: app,
  });
};
const settle = () => act(async () => {});
const refuse = (error: unknown) => hooks.redeem.mockRejectedValueOnce(error);

describe("who the visitor is to the chapter", () => {
  it("has no invite and no house until it is read", () => {
    details.data = undefined;
    const { result } = open();
    expect(result.current.joinInvite).toBeNull();
    expect(result.current.house).toBeNull();
    act(() => {
      result.current.join();
      result.current.open();
      result.current.retry();
    });
    expect(result.current.busy).toBe(false);
    expect(did).toEqual([]);
  });

  it("knows a member by the invite's chapter, not by having any chapter", () => {
    const elsewhere = open({
      memberships: [{ chapter_id: "other", member_id: "m1" }],
    });
    expect(elsewhere.result.current.joinInvite?.case).toBe("no-sharer");
    const here = open({
      memberships: [
        { chapter_id: "other", member_id: "x" },
        { chapter_id: "ch1", member_id: "m1" },
      ],
    });
    expect(here.result.current.joinInvite?.case).toBe("already-member");
    expect(
      open({ memberships: undefined }).result.current.joinInvite?.case,
    ).toBe("no-sharer");
  });

  it("draws a member's own house only while its chapter is the open one", () => {
    hooks.house = OWN_HOUSE;
    const memberships = [{ chapter_id: "ch1", member_id: "m1" }];
    hooks.activeChapter = "other";
    const elsewhere = open({ memberships });
    expect(hooks.houseAsked).toHaveBeenLastCalledWith(false);
    expect(elsewhere.result.current.house?.counts?.home).toBe(2);
    hooks.activeChapter = "ch1";
    const here = open({ memberships });
    expect(hooks.houseAsked).toHaveBeenLastCalledWith(true);
    expect(here.result.current.house?.counts?.home).toBe(3);
  });

  it("never reads a house for someone who isn't a member", () => {
    hooks.activeChapter = "ch1";
    hooks.house = OWN_HOUSE;
    const { result } = open();
    expect(hooks.houseAsked).toHaveBeenLastCalledWith(false);
    expect(result.current.joinInvite?.case).toBe("no-sharer");
  });
});

describe("what they are shown", () => {
  const memberships = [{ chapter_id: "ch1", member_id: "m1" }];
  const dead = () => {
    details.data = card({ state: "expired", house: null });
  };

  it("is the join on a live link, and a dead link's panel on a dead one", () => {
    expect(open().result.current.step).toBe("join");
    dead();
    expect(open().result.current.step).toBe("dead");
  });

  it("is their own room for a member, even on a dead link", () => {
    dead();
    expect(open({ memberships }).result.current.step).toBe("member");
  });

  it("stays arrived once joined, whatever is read after", async () => {
    const { result, rerender } = open();
    act(() => result.current.join());
    await settle();
    dead();
    rerender({ ...app, memberships });
    expect(result.current.step).toBe("arrived");
  });

  it("is the dead link's panel when it dies under Already a member?", async () => {
    refuse({ statusCode: 409, code: POSSIBLE_EXISTING_MEMBER_CODE });
    const { result, rerender } = open();
    act(() => result.current.join());
    await settle();
    expect(result.current.step).toBe("existing");
    dead();
    rerender({ ...app });
    expect(result.current.step).toBe("dead");
  });
});

describe("the join", () => {
  it("joins, opens the chapter, lights your room, and goes on after the beat", async () => {
    const { result } = open();
    act(() => result.current.join());
    expect(result.current.busy).toBe(true);
    await settle();
    expect(hooks.redeem).toHaveBeenCalledWith({
      token: "tok-1",
      accept_terms_privacy: true,
      check_existing_member: true,
    });
    expect(did).toEqual([
      "redeem",
      "record joined",
      "done",
      "joined",
      "select ch1",
    ]);
    expect(result.current.step).toBe("arrived");
    expect(result.current.house).toMatchObject({
      state: "arriving",
      counts: { home: 3, yours: "home" },
    });
    act(() => void vi.advanceTimersByTime(1799));
    expect(did).not.toContain("room");
    act(() => void vi.advanceTimersByTime(1));
    expect(did.filter((each) => each === "room")).toHaveLength(1);
  });

  it("does not go on once the screen has closed", async () => {
    const { result, unmount } = open();
    act(() => result.current.join());
    await settle();
    unmount();
    vi.advanceTimersByTime(5000);
    expect(did).not.toContain("room");
  });

  it("opens the chapter the join named, or the card's when it named none", async () => {
    hooks.redeem.mockResolvedValueOnce({ chapterId: "ch-new" });
    const named = open();
    act(() => named.result.current.join());
    await settle();
    expect(did).toContain("select ch-new");
    hooks.redeem.mockResolvedValueOnce({});
    const unnamed = open();
    act(() => unnamed.result.current.join());
    await settle();
    expect(did).toContain("select ch1");
  });

  it("sends one join for two quick taps", async () => {
    const { result } = open();
    act(() => {
      result.current.join();
      result.current.join();
    });
    await settle();
    expect(hooks.redeem).toHaveBeenCalledTimes(1);
  });

  it("stays the joiner's card while the new membership is read mid-join", async () => {
    let finish: (result: unknown) => void = () => undefined;
    hooks.redeem.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result, rerender } = open();
    act(() => result.current.join());
    rerender({
      ...app,
      memberships: [{ chapter_id: "ch1", member_id: "m-new" }],
    });
    expect(result.current.joinInvite?.case).toBe("no-sharer");
    await act(async () => finish({}));
    expect(result.current.house?.state).toBe("arriving");
  });

  it("asks before it switches chapter, and a no leaves Join ready again", async () => {
    const confirmSwitch = vi.fn(async () => false);
    const { result } = open({ confirmSwitch });
    act(() => result.current.join());
    expect(result.current.busy).toBe(true);
    await settle();
    expect(result.current.busy).toBe(false);
    expect(did).toEqual([]);
    confirmSwitch.mockResolvedValueOnce(true);
    act(() => result.current.join());
    await settle();
    expect(did).toContain("redeem");
  });
});

describe("a join that fails", () => {
  it("says why, and Try again sends the same join", async () => {
    refuse(new TypeError("Failed to fetch"));
    const { result } = open();
    act(() => result.current.join({ asNew: true }));
    await settle();
    expect(result.current.failure).toMatchObject({ retry: true });
    expect(result.current.busy).toBe(false);
    expect(details.refetch).not.toHaveBeenCalled();
    act(() => result.current.retry());
    expect(result.current.failure).toBeNull();
    await settle();
    expect(hooks.redeem).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ check_existing_member: true }),
    );
    expect(result.current.step).toBe("arrived");
  });

  it("is an ordinary join again when the one that failed was", async () => {
    refuse(new TypeError("Failed to fetch"));
    const { result } = open();
    act(() => result.current.join());
    await settle();
    act(() => result.current.retry());
    await settle();
    expect(hooks.redeem).toHaveBeenLastCalledWith(
      expect.objectContaining({ check_existing_member: true }),
    );
  });

  it("records the reason, offline when the visitor was", async () => {
    refuse(new TypeError("Failed to fetch"));
    const { result } = open({ isOffline: true });
    act(() => result.current.join());
    await settle();
    expect(app.record).toHaveBeenCalledWith({
      step: "join-failed",
      reason: "offline",
    });
  });

  it("reads a link that died again, so its card can say so", async () => {
    refuse({ statusCode: 410 });
    const { result } = open();
    act(() => result.current.join());
    await settle();
    expect(details.refetch).toHaveBeenCalledTimes(1);
    expect(result.current.failure).toMatchObject({ retry: false });
  });

  it("shows a member read during it as a member again", async () => {
    refuse(new TypeError("Failed to fetch"));
    const { result } = open({
      memberships: [{ chapter_id: "ch1", member_id: "m1" }],
    });
    act(() => result.current.join());
    expect(result.current.joinInvite?.case).toBe("no-sharer");
    await settle();
    expect(result.current.joinInvite?.case).toBe("already-member");
  });

  it("opens the chapter when they were already in it", async () => {
    refuse({ statusCode: 409 });
    const { result } = open();
    act(() => result.current.join());
    await settle();
    expect(did).toEqual(["done", "select ch1", "home"]);
    expect(result.current.failure).toBeNull();
    expect(result.current.busy).toBe(true);
  });
});

describe("someone who may be a member under another account", () => {
  const EXISTING = {
    statusCode: 409,
    code: POSSIBLE_EXISTING_MEMBER_CODE,
    message: "Kamryn Gavin is already a member of Northfield.",
  };

  it("is asked, not refused, and can join as a new member", async () => {
    refuse(EXISTING);
    const { result } = open();
    act(() => result.current.join());
    await settle();
    expect(result.current.step).toBe("existing");
    expect(result.current.existingLine).toBe(EXISTING.message);
    expect(result.current.busy).toBe(false);
    expect(result.current.failure).toBeNull();
    expect(did).toEqual([]);
    act(() => result.current.join({ asNew: true }));
    await settle();
    expect(result.current.step).toBe("arrived");
  });

  it("joins with the next account after Sign in another way (#8793)", async () => {
    refuse(EXISTING);
    const view = open({ arrivedThen: () => "join" });
    await settle();
    expect(view.result.current.existingLine).not.toBeNull();
    let signedOut: () => void = () => undefined;
    const signOut = () =>
      new Promise<void>((resolve) => {
        signedOut = resolve;
      });
    let leaving: Promise<void> | undefined;
    act(() => {
      leaving = view.result.current.signInAnotherWay(signOut);
    });
    expect(view.result.current.busy).toBe(true);
    await act(async () => {
      signedOut();
      await leaving;
    });
    // Web offers its app only to someone who took no way in yet.
    expect(view.result.current).toMatchObject({
      existingLine: null,
      busy: false,
      then: "join",
    });
    view.rerender({ ...app, signedIn: false });
    act(() => view.result.current.carryOn("join"));
    view.rerender({ ...app, signedIn: true });
    await settle();
    expect(hooks.redeem).toHaveBeenCalledTimes(2);
    expect(view.result.current.step).toBe("arrived");
  });

  it("waits for Join after a sign-in made somewhere else", async () => {
    refuse(EXISTING);
    const view = open({ arrivedThen: () => "join" });
    await settle();
    await act(() => view.result.current.signInAnotherWay(async () => {}));
    view.rerender({ ...app, signedIn: false });
    view.rerender({ ...app, signedIn: true });
    await settle();
    expect(hooks.redeem).toHaveBeenCalledTimes(1);
    expect(view.result.current).toMatchObject({ step: "join", busy: false });
  });

  it("lets go when signing out fails", async () => {
    refuse(EXISTING);
    const { result } = open();
    act(() => result.current.join());
    await settle();
    await act(async () => {
      await result.current
        .signInAnotherWay(() => Promise.reject(new Error("no")))
        .catch(() => undefined);
    });
    expect(result.current.busy).toBe(false);
    expect(result.current.existingLine).toBeNull();
  });
});

describe("opening a chapter they are in", () => {
  it("puts the invite away, switches, and goes home", async () => {
    const { result } = open();
    act(() => result.current.open());
    expect(result.current.busy).toBe(true);
    await settle();
    expect(did).toEqual(["done", "select ch1", "home"]);
  });

  it("stays when the switch is refused", async () => {
    const { result } = open({ confirmSwitch: async () => false });
    act(() => result.current.open());
    await settle();
    expect(did).toEqual([]);
    expect(result.current.busy).toBe(false);
  });
});

describe("what a sign-in started here came back to do", () => {
  it("does nothing by itself with no mark", async () => {
    const { result } = open();
    await settle();
    act(() => void vi.advanceTimersByTime(5000));
    expect(result.current.busy).toBe(false);
    expect(did).toEqual([]);
  });

  it("waits for the session, even with no chapters left to read", async () => {
    const { result } = open({ arrivedThen: () => "join", signedIn: false });
    await settle();
    expect(did).toEqual([]);
    expect(result.current).toMatchObject({ busy: true, then: "join" });
  });

  it("does what the latest way in was for, and only a join holds", () => {
    const { result } = open({ arrivedThen: () => "join", signedIn: false });
    act(() => result.current.release());
    act(() => result.current.carryOn("ask"));
    expect(result.current).toMatchObject({ then: "ask", busy: false });
  });

  it("asks nobody when the mark is gone", async () => {
    vi.mocked(app.mark.take).mockReturnValue(false);
    details.data = card({ state: "expired", house: null });
    open({ arrivedThen: () => "ask" });
    await settle();
    expect(did).toEqual([]);
  });

  it("holds from the first frame, and joins once, when every read is in", async () => {
    details.data = undefined;
    const view = open({
      arrivedThen: () => "join",
      signedIn: false,
      membershipsPending: true,
    });
    expect(view.result.current.busy).toBe(true);
    details.data = card();
    view.rerender({ ...app });
    view.rerender({ ...app, signedIn: true });
    await settle();
    expect(did).toEqual([]);
    view.rerender({ ...app, signedIn: true, membershipsPending: false });
    await settle();
    expect(did.slice(0, 2)).toEqual(["take", "redeem"]);
    view.rerender({ ...app, signedIn: true, membershipsPending: false });
    details.data = card();
    view.rerender({ ...app, signedIn: true, membershipsPending: false });
    await settle();
    expect(hooks.redeem).toHaveBeenCalledTimes(1);
  });

  it("joins after a way in taken on this screen", async () => {
    const view = open({ signedIn: false });
    expect(view.result.current.then).toBeNull();
    act(() => view.result.current.carryOn("join"));
    expect(view.result.current).toMatchObject({
      then: "join",
      busy: true,
    });
    view.rerender({ ...app, signedIn: true });
    await settle();
    expect(hooks.redeem).toHaveBeenCalledTimes(1);
  });

  it("joins with a sign-in that follows an invite that couldn't be read", async () => {
    details.data = undefined;
    details.isError = true;
    const view = open({ arrivedThen: () => "join", signedIn: false });
    await settle();
    details.data = card();
    details.isError = false;
    view.rerender({ ...app });
    act(() => view.result.current.carryOn("join"));
    view.rerender({ ...app, signedIn: true });
    await settle();
    expect(hooks.redeem).toHaveBeenCalledTimes(1);
    expect(view.result.current.step).toBe("arrived");
  });

  it("lets go when that sign-in was given up", () => {
    const { result } = open({ signedIn: false });
    act(() => result.current.carryOn("join"));
    expect(result.current.busy).toBe(true);
    act(() => result.current.release());
    expect(result.current.busy).toBe(false);
  });

  it.each([
    ["they are in the chapter already", { isMember: true }],
    ["the link died meanwhile", { state: "expired" as const }],
    ["the mark is gone", { marked: false }],
  ])("lets go instead of joining when %s", async (_, now) => {
    const { isMember, state, marked } = now as {
      isMember?: boolean;
      state?: "expired";
      marked?: boolean;
    };
    if (state) details.data = card({ state, house: null });
    if (marked === false) vi.mocked(app.mark.take).mockReturnValue(false);
    const { result } = open({
      arrivedThen: () => "join",
      memberships: isMember ? [{ chapter_id: "ch1", member_id: "m1" }] : [],
    });
    await settle();
    expect(app.mark.take).toHaveBeenCalledWith("join");
    expect(hooks.redeem).not.toHaveBeenCalled();
    expect(did).not.toContain("ask");
    expect(result.current.busy).toBe(false);
  });

  it("clears the mark and lets go when the invite can't be read", async () => {
    details.data = undefined;
    details.isError = true;
    const { result } = open({ arrivedThen: () => "join", signedIn: false });
    await settle();
    expect(did).toEqual(["clear"]);
    expect(result.current.busy).toBe(false);
  });

  it("asks for a new link only while the link is dead", async () => {
    const live = open({ arrivedThen: () => "ask" });
    expect(live.result.current.busy).toBe(false);
    await settle();
    expect(did).toEqual(["take"]);
    details.data = card({ state: "expired", house: null });
    open({ arrivedThen: () => "ask" });
    await settle();
    expect(did).toEqual(["take", "take", "ask"]);
    did = [];
    open({
      arrivedThen: () => "ask",
      memberships: [{ chapter_id: "ch1", member_id: "m1" }],
    });
    await settle();
    expect(did).toEqual(["take"]);
  });
});
