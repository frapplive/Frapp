import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ONBOARDING_PROFILE_ANSWERED_EVENT } from "@repo/validation";
import type { NamedAccount } from "./name-boxes";
import {
  useFinishJoining,
  useOwnRoom,
  useWelcomeFlow,
} from "./use-welcome-flow";

const api = vi.hoisted(() => ({
  me: { data: undefined, isError: false } as Record<string, unknown>,
  updateUser: vi.fn(),
  finish: vi.fn(),
  chapter: undefined as unknown,
  house: undefined as unknown,
}));
vi.mock("./use-user", () => ({
  useCurrentUser: () => api.me,
  useUpdateUser: () => ({ mutateAsync: api.updateUser }),
}));
vi.mock("./use-nickname", () => ({
  useOwnNickname: () => ({ data: undefined }),
  useSetOwnNickname: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("./use-members", () => ({
  useUpdateOnboarding: () => ({ mutateAsync: api.finish }),
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: api.chapter }),
}));
vi.mock("./use-house", () => ({ useHouse: () => ({ data: api.house }) }));

const account = (over: Partial<NamedAccount> = {}) => {
  api.me = {
    data: { id: "u-rusty", display_name: "Rusty Cartwright", ...over },
    isError: false,
    refetch: vi.fn(),
  };
};

beforeEach(() => {
  account();
  api.updateUser.mockReset().mockResolvedValue(undefined);
  api.finish.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("the name of a member who hasn't finished joining", () => {
  const photo = { picked: false, send: vi.fn(async () => undefined) };
  const track = vi.fn();
  const start = (nameOnly = false) =>
    renderHook(() => useWelcomeFlow({ nameOnly, photo, track }));
  beforeEach(() => {
    photo.picked = false;
    vi.clearAllMocks();
    api.updateUser.mockResolvedValue(undefined);
  });

  it("asks nothing until the account is read", () => {
    api.me = { data: undefined, isError: false };
    const { result, rerender } = start();
    expect(result.current.step).toBe("reading");
    account();
    rerender();
    expect(result.current.step).toBe("name");
  });

  it("is at the name when the account can't be read, which says so", () => {
    api.me = { data: undefined, isError: true, error: { statusCode: 503 } };
    const { result } = start();
    expect(result.current.step).toBe("name");
    expect(result.current.named.failure).toMatchObject({ retry: true });
  });

  it("isn't asked of someone whose name is theirs already", () => {
    account({ display_name_locked: true });
    expect(start().result.current.step).toBe("named");
  });

  it("is saved, then their photo, and the funnel hears what came of it", async () => {
    photo.picked = true;
    const { result } = start();
    await act(async () => result.current.give());
    expect(api.updateUser).toHaveBeenCalledWith({
      first_name: "Rusty",
      last_name: "Cartwright",
    });
    expect(photo.send).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith(
      ONBOARDING_PROFILE_ANSWERED_EVENT,
      expect.objectContaining({ photo: "added" }),
    );
    expect(result.current).toMatchObject({ step: "named", doing: false });
  });

  it("isn't counted as joining for a member who owes only their name (#8209)", async () => {
    const { result } = start(true);
    await act(async () => result.current.give());
    expect(result.current.step).toBe("named");
    expect(track).not.toHaveBeenCalled();
  });

  it("stays where it was when the save fails, with nothing sent", async () => {
    api.updateUser.mockRejectedValueOnce({ statusCode: 503 });
    const { result } = start();
    await act(async () => result.current.give());
    expect(result.current).toMatchObject({ step: "name", doing: false });
    expect(result.current.named.failure).not.toBeNull();
    expect(photo.send).not.toHaveBeenCalled();
    await act(async () => result.current.give());
    expect(result.current.step).toBe("named");
  });

  it("is saved once for two quick taps", async () => {
    const { result } = start();
    await act(async () => {
      result.current.give();
      result.current.give();
    });
    expect(api.updateUser).toHaveBeenCalledTimes(1);
  });
});

describe("the room they are in", () => {
  it("is their chapter's, with everyone else on the wall and their own frame over the fire", () => {
    api.chapter = {
      name: "Kappa Tau Gamma",
      university: "Cyprus-Rhodes University",
      accent_color: "#1E4FA3",
      branding: { designation: "Epsilon Chi", founded_at: 1919 },
    };
    api.house = {
      viewer_member_id: "m-rusty",
      members: [
        { id: "m-rusty", display_name: "Rusty Cartwright", avatar_url: null },
        { id: "m-casey", display_name: "Casey Cartwright", avatar_url: null },
        { id: "m-calvin", display_name: "Calvin Owens", avatar_url: "c.jpg" },
      ],
    };
    const you = { initials: "RC", photo: null, waiting: false };
    const room = renderHook(() => useOwnRoom()).result.current;
    expect(room(you)).toMatchObject({
      place: "room",
      accent: "#1E4FA3",
      name: "Kappa Tau Gamma",
      school: "Cyprus-Rhodes University",
      plaque: { title: "Epsilon Chi", line: "Est. 1919" },
      people: [
        { id: "m-calvin", initials: "CO", photo: "c.jpg" },
        { id: "m-casey", initials: "CC", photo: null },
      ],
      you,
    });
    expect(room(you, { isIn: true }).light).toBeGreaterThan(room(you).light);
  });

  it("is a room even before any of it is read", () => {
    api.chapter = undefined;
    api.house = undefined;
    const room = renderHook(() => useOwnRoom()).result.current;
    expect(room(null)).toMatchObject({ place: "room", people: [], you: null });
  });
});

describe("the end of joining", () => {
  const done = () => renderHook(() => useFinishJoining());

  it("is marked once, however often it is reached", async () => {
    const { result } = done();
    await act(async () => {
      await Promise.all([result.current.finish(), result.current.finish()]);
    });
    expect(api.finish).toHaveBeenCalledTimes(1);
    expect(api.finish).toHaveBeenCalledWith({ has_completed_onboarding: true });
    expect(result.current).toMatchObject({ finished: true, failed: false });
  });

  // The app's gate would send them straight back, for as long as it lasts.
  it("isn't over until it lands, and is said and tried again", async () => {
    api.finish.mockRejectedValueOnce({ statusCode: 503 });
    const { result } = done();
    await act(async () => expect(await result.current.finish()).toBe(false));
    expect(result.current).toMatchObject({
      finished: false,
      failed: true,
      failure: { retry: true },
    });
    await act(async () => expect(await result.current.finish()).toBe(true));
    expect(result.current).toMatchObject({ finished: true, failure: null });
  });
});
