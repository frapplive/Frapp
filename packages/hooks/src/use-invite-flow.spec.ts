import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_DELETED_MESSAGE,
  POSSIBLE_EXISTING_MEMBER_CODE,
  START_WORDS,
} from "@repo/validation";
import type { InviteDetails } from "./invite-card";
import {
  HOUSE_KNOWN_MS,
  useInviteFlow,
  type InviteFlowApp,
} from "./use-invite-flow";

const KTG = "Kappa Tau Gamma";

const api = vi.hoisted(() => ({
  details: {} as Record<string, unknown>,
  chapters: {} as Record<string, unknown>,
  redeem: vi.fn(),
  record: vi.fn(),
  activeChapter: null as string | null,
}));
vi.mock("./use-invites", () => ({
  useInviteDetails: () => api.details,
  useRedeemInvite: () => ({ mutateAsync: api.redeem }),
}));
vi.mock("./use-chapters", () => ({
  useListChapters: () => api.chapters,
  useCurrentChapter: () => ({
    data: api.activeChapter ? { id: api.activeChapter } : undefined,
  }),
}));
vi.mock("./use-frapp-client", () => ({
  useActiveChapterId: () => api.activeChapter,
}));
vi.mock("./use-invite-funnel", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useInviteFunnel: () => api.record,
}));

const person = (id: string, initials: string, avatar_url: string | null) => ({
  id,
  initials,
  avatar_url,
  pledge_class_id: null,
  joined_at: "2026-09-01T00:00:00Z",
});
function card(over: Partial<InviteDetails> = {}): InviteDetails {
  return {
    chapter_id: "ktg",
    chapter_name: KTG,
    university: "Cyprus-Rhodes University",
    school_short: "Cyprus-Rhodes",
    designation: "Epsilon Chi",
    founded_year: 1919,
    mark_text: "KTG",
    accent_color: "#1E4FA3",
    state: "live",
    member_count: 48,
    sharer: {
      first_name: "Casey",
      last_initial: "C",
      role_title: "President",
      avatar_url: "casey.jpg",
    },
    house: {
      classes: [],
      members: [
        person("m1", "CO", null),
        person("m2", "CC", "casey.jpg"),
        person("m3", "AH", null),
      ],
      invited_pending: 2,
    },
    ...over,
  } as InviteDetails;
}
/** Refuses the next chapter switch, as the server or a lost connection does. */
const wontOpen = (refused = false) =>
  vi.mocked(app.selectChapter).mockImplementationOnce(async (_id, options) => {
    if (refused) options.onRefused();
    return false;
  });
const reads = (invite: InviteDetails | undefined, error: unknown = null) => {
  api.details = {
    data: invite,
    isError: error !== null,
    error,
    isFetching: false,
    refetch: vi.fn(async () => ({ data: invite })),
  };
};
const memberOf = (...ids: string[]) => {
  const data = ids.map((chapter_id) => ({ chapter_id }));
  api.chapters = {
    data,
    isPending: false,
    refetch: vi.fn(async () => ({ data })),
  };
};

/** Everything that was done, in the order it was done. */
let did: string[];
let app: InviteFlowApp;
const notes = (name: string) => () => void did.push(name);
const who = () => ({
  named: {
    save: vi.fn<(onFailed?: (cause: unknown) => void) => Promise<boolean>>(
      async () => {
        did.push("save name");
        return true;
      },
    ),
    answered: () => ({ photo: "added", name_step: "added" }) as const,
  },
  photo: { picked: true, send: vi.fn(async () => void did.push("send photo")) },
});

beforeEach(() => {
  did = [];
  reads(card());
  memberOf();
  api.activeChapter = null;
  api.record
    .mockReset()
    .mockImplementation(({ step }) => void did.push(`record ${step}`));
  api.redeem.mockReset().mockImplementation(async () => {
    did.push("redeem");
    return { chapterId: "ktg" };
  });
  app = {
    token: "tok-1",
    visitId: "visit-1",
    session: "in",
    offline: false,
    door: { opened: () => true, open: vi.fn(notes("door")) },
    signOut: async () => void did.push("sign out"),
    selectChapter: vi.fn(async (id) => did.push(`select ${id}`) > 0),
    forget: notes("forget"),
    onJoined: notes("felt"),
    track: vi.fn((event) => void did.push(event)),
    go: {
      home: notes("home"),
      back: notes("back"),
      find: notes("find"),
      toInvite: (token) => void did.push(`to ${token}`),
    },
  };
});
afterEach(cleanup);

function start(over: Partial<InviteFlowApp> = {}) {
  Object.assign(app, over);
  const flow = renderHook((props: InviteFlowApp) => useInviteFlow(props), {
    initialProps: app,
  });
  // What is recorded as it opens is asked about by its own test.
  did = [];
  return {
    ...flow,
    now: (next: Partial<InviteFlowApp> = {}) => {
      app = { ...app, ...next };
      flow.rerender(app);
    },
  };
}
const settle = () => act(async () => {});
const refuse = (error: unknown) => api.redeem.mockRejectedValueOnce(error);
const joinFailures = () =>
  api.record.mock.calls
    .map(([step]) => step)
    .filter(({ step }) => step === "join-failed");

describe("who the visitor is to the chapter", () => {
  it("says nothing until the invite, the session and their chapters are read", () => {
    reads(undefined);
    const { result, now } = start({ session: "reading" });
    expect(result.current).toMatchObject({ step: "reading", card: null });
    reads(card());
    now();
    expect(result.current.step).toBe("reading");
    api.chapters = { isPending: true };
    now({ session: "in" });
    expect(result.current.step).toBe("reading");
    memberOf();
    now();
    expect(result.current.step).toBe("name");
  });

  it("shows the ways in to someone signed out, and the door to someone signed in already", () => {
    const { result, now } = start({
      session: "out",
      door: { opened: () => false, open: notes("door") },
    });
    expect(result.current.step).toBe("invite");
    now({ session: "in" });
    expect(result.current.step).toBe("door");
    act(() => result.current.goIn());
    expect(did).toContain("door");
    expect(result.current.step).toBe("name");
    act(() => result.current.back?.());
    expect(result.current.step).toBe("door");
  });

  it("goes from the ways in to the room, with no other screen between", () => {
    const { result, now } = start({
      session: "out",
      door: { opened: () => false, open: notes("door") },
    });
    act(() => result.current.goIn());
    api.chapters = { isPending: true };
    now({ session: "in" });
    expect(result.current.step).toBe("invite");
    memberOf();
    now();
    expect(result.current.step).toBe("name");
  });

  it("knows a member by the invite's own chapter, on a dead link too", () => {
    memberOf("other");
    const { result, now } = start();
    expect(result.current.step).toBe("name");
    memberOf("other", "ktg");
    now();
    expect(result.current.step).toBe("member");
    reads(card({ state: "expired", house: null }));
    now();
    expect(result.current.step).toBe("member");
  });

  it("tells a link that isn't an invite from one that couldn't be read", () => {
    reads(undefined, { statusCode: 404 });
    const { result, now } = start();
    expect(result.current.step).toBe("unknown");
    reads(undefined, { statusCode: 503 });
    now();
    expect(result.current.step).toBe("failed");
    act(() => result.current.unread?.retry());
    expect(api.details.refetch).toHaveBeenCalled();
  });

  it("keeps an invite it has read when reading it again fails", () => {
    reads(card(), { statusCode: 503 });
    expect(start().result.current.step).toBe("name");
  });

  it("sends a member back to where they were, and anyone else to find their chapter", () => {
    memberOf("other");
    const { result, now } = start({
      door: { opened: () => false, open: notes("door") },
    });
    expect(result.current.findAnother).toBeNull();
    act(() => result.current.back?.());
    expect(did).toEqual(["forget", "back"]);
    did = [];
    memberOf();
    now();
    expect(result.current.back).toBeNull();
    act(() => result.current.findAnother?.());
    expect(did).toEqual(["forget", "find"]);
  });

  it("records the card once for each state it was seen in", () => {
    const { now } = start({ session: "out" });
    now();
    now({ session: "in" });
    reads(card({ state: "expired" }));
    now();
    expect(api.record.mock.calls.map(([step]) => step)).toEqual([
      { step: "card-viewed", state: "live", signed_in: false },
      { step: "card-viewed", state: "live", signed_in: true },
      { step: "card-viewed", state: "expired", signed_in: true },
    ]);
  });
});

describe("what it says", () => {
  it("names the sharer, their title and the chapter", () => {
    expect(start().result.current.card).toMatchObject({
      sharer: { name: "Casey C.", title: "President", photo: "casey.jpg" },
      school: "Cyprus-Rhodes University",
      title: START_WORDS.invited("Casey", KTG),
      line: START_WORDS.inside(48),
    });
  });

  it("names nobody once the sharer has left", () => {
    reads(card({ sharer: null, invited_by: "Casey Cartwright" }));
    const words = start().result.current.card;
    expect(words).toMatchObject({
      sharer: null,
      title: START_WORDS.invitedBy(KTG),
    });
    expect(JSON.stringify(words)).not.toContain("Casey");
  });
});

describe("the house behind it", () => {
  const you = { initials: "RC", photo: null, waiting: true };

  it("is the chapter's own, from the street", () => {
    expect(start().result.current.street).toMatchObject({
      place: "street",
      letters: "KTG",
      accent: "#1E4FA3",
    });
  });

  it("is a room with only the people the invite tells of, faces first", () => {
    const room = start().result.current.room(you);
    expect(room).toMatchObject({
      place: "room",
      name: KTG,
      school: "Cyprus-Rhodes",
      plaque: { title: "Epsilon Chi", line: "Est. 1919" },
      you,
    });
    expect(room.people.map(({ id }) => id)).toEqual(["m2", "m1", "m3"]);
    expect(room.light).toBeLessThan(1);
  });

  it("isn't shown until it is known whose it is, and is Frapp's own when that takes long", () => {
    vi.useFakeTimers();
    reads(undefined);
    const { result, now } = start({
      session: "out",
      door: { opened: () => false, open: notes("door") },
    });
    expect(result.current.whileReading()).toBeNull();
    // Back from Apple or Google, who left from the street.
    now({ session: "in" });
    expect(result.current.whileReading(true)).toBeNull();
    act(() => vi.advanceTimersByTime(HOUSE_KNOWN_MS));
    expect(result.current.whileReading(true)).toMatchObject({
      place: "street",
      letters: null,
    });
    vi.useRealTimers();
  });

  it("is the bare room for someone looking for a chapter", () => {
    reads(undefined);
    const { result, now } = start({
      session: "out",
      door: { opened: () => false, open: notes("door") },
    });
    now({ session: "in" });
    expect(result.current.whileReading()).toMatchObject({
      place: "room",
      name: "",
    });
    memberOf("other");
    now();
    expect(result.current.whileReading()).toBeNull();
  });

  it("is the chapter's as soon as its invite is read, and stays it as the account changes", () => {
    const { result, now } = start({
      session: "reading",
      door: { opened: () => false, open: notes("door") },
    });
    expect(result.current.whileReading()).toMatchObject({
      place: "street",
      letters: "KTG",
    });
    now({ session: "in" });
    // Signing out drops what this browser has read, the invite with it.
    reads(undefined);
    now({ session: "out" });
    expect(result.current.step).toBe("invite");
    expect(result.current.street.letters).toBe("KTG");
  });

  it("goes up to the door with another link in hand", () => {
    reads(card({ state: "expired" }));
    const { result } = start();
    act(() => result.current.paste());
    expect(result.current.street).toMatchObject({
      place: "porch",
      letters: "KTG",
    });
  });
});

describe("the join", () => {
  it("saves the name, joins, opens the chapter, then sends the photo", async () => {
    const { result, now } = start();
    act(() => result.current.join(who()));
    expect(result.current.doing).toBe(true);
    await settle();
    expect(did).toEqual([
      "save name",
      "redeem",
      "record joined",
      "felt",
      "select ktg",
      "forget",
    ]);
    expect(result.current).toMatchObject({ step: "joined", doing: false });
    // Not under the last chapter, or none: the app has to be in this one.
    api.activeChapter = "ktg";
    now();
    now();
    expect(did.slice(6)).toEqual(["send photo", "onboarding-profile-answered"]);
    expect(app.track).toHaveBeenCalledWith("onboarding-profile-answered", {
      photo: "added",
      name_step: "added",
    });
    const you = { initials: "RC", photo: null, waiting: false };
    expect(result.current.room(you)).toMatchObject({ light: 1, you });
  });

  it("asks whether they are in already, and accepts the Terms beside its button", async () => {
    const { result } = start();
    act(() => result.current.join(who()));
    await settle();
    expect(api.redeem).toHaveBeenCalledWith({
      token: "tok-1",
      accept_terms_privacy: true,
      check_existing_member: true,
    });
  });

  it("opens the invite's chapter when the join named none", async () => {
    api.redeem.mockResolvedValueOnce({});
    const { result } = start();
    act(() => result.current.join(who()));
    await settle();
    expect(did).toContain("select ktg");
  });

  it("joins nobody by itself, whatever a sign-in came back with", async () => {
    const { now } = start({ session: "out" });
    now({ session: "in" });
    await settle();
    expect(api.redeem).not.toHaveBeenCalled();
  });

  it("doesn't join under a name that wasn't saved, and records why", async () => {
    const { result } = start();
    const unsaved = who();
    unsaved.named.save.mockImplementation(async (onFailed) => {
      onFailed?.({ statusCode: 503 });
      return false;
    });
    act(() => result.current.join(unsaved));
    await settle();
    expect(api.redeem).not.toHaveBeenCalled();
    expect(joinFailures()).toEqual([{ step: "join-failed", reason: "server" }]);
    expect(result.current).toMatchObject({ step: "name", doing: false });
  });

  it("sends one join for two quick taps", async () => {
    const { result } = start();
    act(() => {
      result.current.join(who());
      result.current.join(who());
    });
    await settle();
    expect(api.redeem).toHaveBeenCalledTimes(1);
  });

  it("stays the same room while the join lands, though the link is used up and they are read as a member", async () => {
    let land: (result: object) => void = () => {};
    api.redeem.mockReturnValueOnce(new Promise((done) => (land = done)));
    const { result, now } = start();
    act(() => result.current.join(who()));
    await settle();
    memberOf("ktg");
    reads(card({ state: "used", house: null }));
    now();
    expect(result.current).toMatchObject({ step: "name", back: null });
    // And while their chapters are being read again.
    api.chapters = { data: undefined, isPending: true };
    now();
    expect(result.current).toMatchObject({ step: "name", back: null });
    await act(async () => land({ chapterId: "ktg" }));
    expect(result.current.step).toBe("joined");
    // Read again, the invite has them on the wall, where their own frame is up.
    const house = card().house!;
    const you = person("m-rusty", "RC", null);
    reads(card({ house: { ...house, members: [you, ...house.members] } }));
    now();
    expect(
      result.current
        .room({ initials: "RC", photo: null, waiting: false })
        .people.map(({ id }) => id),
    ).toEqual(["m2", "m1", "m3"]);
  });

  it("asks before it switches chapter, and a no leaves Join as it was", async () => {
    const confirmSwitch = vi.fn(async () => false);
    const { result } = start({ confirmSwitch });
    act(() => result.current.join(who()));
    await settle();
    expect(did).toEqual([]);
    expect(result.current).toMatchObject({ step: "name", doing: false });
    confirmSwitch.mockResolvedValue(true);
    act(() => result.current.join(who()));
    await settle();
    expect(result.current.step).toBe("joined");
  });
});

describe("a join that fails", () => {
  it("says why, and another press joins", async () => {
    refuse({ statusCode: 503 });
    const { result } = start();
    act(() => result.current.join(who()));
    await settle();
    expect(result.current).toMatchObject({
      step: "name",
      doing: false,
      failure: { retry: true, asNew: false },
    });
    act(() => result.current.join(who()));
    expect(result.current.failure).toBeNull();
    await settle();
    expect(result.current.step).toBe("joined");
  });

  it("records the reason, offline when they were", async () => {
    refuse({ statusCode: 429 });
    const { result, now } = start();
    act(() => result.current.join(who()));
    await settle();
    refuse(new TypeError("Failed to fetch"));
    now({ offline: true });
    act(() => result.current.join(who()));
    await settle();
    expect(joinFailures().map(({ reason }) => reason)).toEqual([
      "rate_limited",
      "offline",
    ]);
  });

  it("is the dead link's own screen when the link died, with no toast over it", async () => {
    refuse({ statusCode: 410 });
    const { result, now } = start();
    api.details.refetch = vi.fn(async () => {
      const data = card({ state: "expired" });
      reads(data);
      return { data };
    });
    act(() => result.current.join(who()));
    await settle();
    now();
    expect(result.current).toMatchObject({ step: "dead", failure: null });
    expect(joinFailures()).toEqual([{ step: "join-failed", reason: "gone" }]);
  });

  it("says a deleted account can't join, though its link is fine", async () => {
    refuse({ statusCode: 410, message: ACCOUNT_DELETED_MESSAGE });
    const { result } = start();
    act(() => result.current.join(who()));
    await settle();
    expect(result.current.step).toBe("name");
    expect(result.current.failure?.line).toContain("deleted");
  });

  it("opens the chapter when they were already in it", async () => {
    refuse({ statusCode: 409 });
    const { result } = start();
    act(() => result.current.join(who()));
    await settle();
    expect(did).toEqual(["save name", "select ktg", "forget", "home"]);
    expect(joinFailures()).toEqual([]);
  });

  /** The join landed, and its answer never came. */
  async function unanswered() {
    refuse(new TypeError("Failed to fetch"));
    const flow = start();
    act(() => flow.result.current.join(who()));
    await settle();
    did = [];
    return flow;
  }

  it("goes on as joined when a one-person link was used up by a join whose answer was lost", async () => {
    const { result } = await unanswered();
    refuse({ statusCode: 410 });
    api.details.refetch = vi.fn(async () => ({
      data: card({ state: "used" }),
    }));
    api.chapters.refetch = vi.fn(async () => ({
      data: [{ chapter_id: "ktg" }],
    }));
    act(() => result.current.join(who()));
    await settle();
    expect(did).toContain("record joined");
    expect(result.current).toMatchObject({ step: "joined", failure: null });
    // The lost one is the only failure there was.
    expect(joinFailures()).toHaveLength(1);
  });

  it("goes on as joined when the chapter says so after a join whose answer was lost", async () => {
    const { result } = await unanswered();
    refuse({ statusCode: 409 });
    act(() => result.current.join(who()));
    await settle();
    expect(result.current.step).toBe("joined");
    expect(did).not.toContain("home");
  });
});

describe("a chapter that won't open", () => {
  it("is said, joins nobody twice, and the photo still goes once it opens", async () => {
    const { result, now } = start();
    wontOpen();
    const rusty = who();
    act(() => result.current.join(rusty));
    await settle();
    expect(result.current).toMatchObject({
      step: "name",
      doing: false,
      back: null,
      failure: { line: START_WORDS.chapterFailed, retry: true },
    });
    // The chapter they were in is still the one open, and the invite waits.
    expect(did).not.toContain("forget");
    act(() => result.current.join(rusty));
    await settle();
    expect(api.redeem).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ step: "joined", failure: null });
    expect(did).toContain("forget");
    api.activeChapter = "ktg";
    now();
    expect(rusty.photo.send).toHaveBeenCalledTimes(1);
  });

  it("keeps a member where they are, to open it again", async () => {
    memberOf("ktg");
    const { result } = start();
    wontOpen();
    act(() => result.current.open());
    await settle();
    expect(did).toEqual([]);
    expect(result.current).toMatchObject({
      step: "member",
      doing: false,
      failure: { retry: true },
    });
    act(() => result.current.open());
    await settle();
    expect(did).toEqual(["select ktg", "forget", "home"]);
  });

  it("isn't tried again for someone it has removed", async () => {
    memberOf("ktg");
    const { result } = start();
    wontOpen(true);
    act(() => result.current.open());
    await settle();
    expect(result.current.failure).toMatchObject({
      line: START_WORDS.chapterRefused,
      retry: false,
    });
    expect(api.chapters.refetch).toHaveBeenCalledTimes(1);
  });

  it("is nothing to the next account at the same door", async () => {
    const { result, now } = start();
    wontOpen();
    act(() => result.current.join(who()));
    await settle();
    now({ session: "out" });
    expect(result.current.step).toBe("invite");
    now({ session: "in" });
    act(() => result.current.join(who()));
    await settle();
    expect(api.redeem).toHaveBeenCalledTimes(2);
  });
});

describe("someone who may be a member under another account", () => {
  const line = `Rusty Cartwright is already a member of ${KTG}.`;
  const alike = {
    statusCode: 409,
    code: POSSIBLE_EXISTING_MEMBER_CODE,
    message: line,
  };
  async function asked() {
    refuse(alike);
    const flow = start();
    act(() => flow.result.current.join(who()));
    await settle();
    return flow;
  }

  it("is asked, not refused, and can join as someone new", async () => {
    const { result } = await asked();
    expect(result.current).toMatchObject({
      step: "existing",
      existing: line,
      failure: null,
    });
    expect(joinFailures()).toEqual([]);
    expect(api.record).toHaveBeenLastCalledWith({
      step: "already-member-asked",
    });
    const again = who();
    act(() => result.current.join(again, { asNew: true }));
    await settle();
    expect(api.redeem).toHaveBeenLastCalledWith({
      token: "tok-1",
      accept_terms_privacy: true,
    });
    // The first press saved it.
    expect(again.named.save).not.toHaveBeenCalled();
    expect(result.current.step).toBe("joined");
  });

  it("tries the same join again when that one fails", async () => {
    const { result } = await asked();
    refuse({ statusCode: 503 });
    act(() => result.current.join(who(), { asNew: true }));
    await settle();
    expect(result.current).toMatchObject({
      step: "existing",
      failure: { asNew: true },
    });
  });

  it("can go back to their name", async () => {
    const { result } = await asked();
    act(() => result.current.back?.());
    expect(result.current.step).toBe("name");
  });

  it("signs out to this same house, and starts afresh with the next account (#8793)", async () => {
    const { result, now } = await asked();
    act(() => result.current.signInAnotherWay());
    await settle();
    expect(did).toContain("sign out");
    now({ session: "out" });
    expect(result.current).toMatchObject({ step: "invite", existing: null });
    act(() => result.current.goIn());
    now({ session: "in" });
    expect(result.current.step).toBe("name");
  });

  it("stays, and says so, when signing out fails", async () => {
    const { result, now } = await asked();
    now({ signOut: vi.fn().mockRejectedValue({ statusCode: 503 }) });
    act(() => result.current.signInAnotherWay());
    await settle();
    expect(result.current).toMatchObject({ step: "existing", doing: false });
    // Try again on the toast is the join's, and would join them here.
    expect(result.current.failure).toMatchObject({ retry: false });
  });

  it("is the dead link's screen when the link dies under it", async () => {
    const { result, now } = await asked();
    reads(card({ state: "expired" }));
    now();
    expect(result.current.step).toBe("dead");
  });
});

describe("opening a chapter they are in", () => {
  beforeEach(() => memberOf("ktg"));

  it("switches, puts the invite away, and goes home", async () => {
    const { result } = start();
    act(() => result.current.open());
    await settle();
    expect(did).toEqual(["select ktg", "forget", "home"]);
  });

  it("stays when the switch is refused", async () => {
    const { result } = start({ confirmSwitch: async () => false });
    act(() => result.current.open());
    await settle();
    expect(did).toEqual([]);
    expect(result.current.doing).toBe(false);
  });
});

describe("another link", () => {
  function pasting(session: InviteFlowApp["session"] = "out") {
    reads(card({ state: "expired" }));
    const flow = start({ session });
    act(() => flow.result.current.paste());
    return flow;
  }
  const paste = (flow: ReturnType<typeof pasting>, link: string) => {
    act(() => flow.result.current.typeLink(link));
    act(() => flow.result.current.openLink());
  };

  it("opens its own house, signed out too", () => {
    const flow = pasting();
    paste(flow, "https://app.frapp.live/join?token=other-token-123");
    expect(did).toEqual(["to other-token-123"]);
  });

  it("says when it isn't one, until it is typed in again", () => {
    const flow = pasting();
    paste(flow, "hello there");
    expect(flow.result.current.linkError).toBe(START_WORDS.badLink);
    act(() => flow.result.current.typeLink("hello"));
    expect(flow.result.current.linkError).toBeNull();
    expect(did).toEqual(["record join-failed"]);
    expect(joinFailures()).toEqual([
      { step: "join-failed", reason: "wrong_link" },
    ]);
  });

  it("opens from the Paste button, and says what else it was", () => {
    const flow = pasting();
    act(() => void flow.result.current.openPasted("correct-horse-battery"));
    expect(flow.result.current.linkError).toBe(START_WORDS.badLink);
    act(() => flow.result.current.pasteFailed());
    expect(joinFailures()).toEqual([
      { step: "join-failed", reason: "wrong_link" },
      { step: "join-failed", reason: "other" },
    ]);
    const other = "00000000-0000-4000-8000-000000000001";
    act(
      () =>
        void flow.result.current.openPasted(
          `https://app.frapp.live/join?token=${other}`,
        ),
    );
    expect(did.at(-1)).toBe(`to ${other}`);
  });

  it("reads this one again when it is the same link", () => {
    const flow = pasting();
    paste(flow, "https://app.frapp.live/join?token=tok-1");
    expect(flow.result.current.step).toBe("dead");
    expect(api.details.refetch).toHaveBeenCalled();
  });
});
