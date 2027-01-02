/** @vitest-environment jsdom */
import { onlineManager } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { START_WORDS } from "@repo/validation";
import { membershipsRead } from "./app-gate";
import { CHANNEL_LIST_KEY } from "./channel-list-key";
import { DEFAULT_CHAPTER_ACCENT } from "./chapter-identity";
import {
  choiceByHand,
  choiceFromDirectoryRow,
  heldFoundingChoice,
  holdFoundingChoice,
} from "./founding";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import { accessibleChaptersQuery } from "./use-chapters";
import {
  useFoundFlow,
  useFoundingStart,
  type FoundCalls,
  type FoundWaits,
} from "./use-found-flow";

/** A chapter of a made-up organization, as the directory answers it. */
const ROW = {
  id: "dir-ktg",
  org_letters: "ΚΤΓ",
  org_name: "Kappa Tau Gamma",
  archetype: "ifc",
  chapter_designation: "Epsilon Chi",
  university: "Cyprus-Rhodes University",
  university_short: "Cyprus-Rhodes",
  founded_year: 1919,
  default_colors: { accent: "#A6192E" },
  website: null,
  on_frapp: false,
};
const PICKED = choiceFromDirectoryRow(ROW as never, null);
const WAITS: FoundWaits = { hang: 500, beat: 400, longest: 8000, copied: 900 };

const CASEY = {
  id: "u-casey",
  email: "casey@cru.example",
  display_name: "",
  first_name: null as string | null,
  last_name: null as string | null,
  name_confirmed_at: null as string | null,
  display_name_locked: false,
  avatar_url: null,
};
const RUSTY = {
  ...CASEY,
  id: "u-rusty",
  display_name: "Rusty Cartwright",
  first_name: "Rusty",
  last_name: "Cartwright",
  name_confirmed_at: "2026-11-01T00:00:00Z",
  display_name_locked: true,
};
const CHANNELS = [
  { id: "c-ann", name: "announcements", type: "PUBLIC" },
  { id: "c-gen", name: "general", type: "PUBLIC" },
  { id: "c-alum", name: "alumni", type: "PUBLIC" },
];

type Answer = () => unknown;
const never = () => new Promise(() => undefined);
const refuses =
  (error: object): Answer =>
  () =>
    Promise.reject(Object.assign(new Error("refused"), error));

describe("starting a chapter", () => {
  /** Every request in the order it was sent, analytics left out. */
  let asked: string[];
  let steps: string[];
  let answers: Record<string, Answer>;
  let me: typeof CASEY;
  let linkMade: boolean;
  let active: string | null;
  const queryClient = { current: createTestQueryClient() };

  const shared = vi.fn(async () => true);
  const selected = vi.fn(async (id: string) => {
    asked.push("select");
    active = id;
    return true;
  });
  const copying = {
    shownFor: vi.fn(() => null as "copied" | "failed" | null),
    copy: vi.fn(async () => true),
  };
  const say = vi.fn();
  const go = { toFind: vi.fn(), intoApp: vi.fn() };
  const logo = { send: vi.fn(async () => undefined) };
  const photo = { print: null, send: vi.fn(async () => undefined) };
  const joinUrl = vi.fn((token: string) => `https://frapp.example/${token}`);
  const calls: FoundCalls = {
    selectChapter: selected,
    joinUrl,
    share: shared,
  };

  const ask =
    (method: string) =>
    async (path: string, options?: { body?: Record<string, unknown> }) => {
      if (path === "/v1/analytics/events") {
        const { name, properties } = options!.body as {
          name: string;
          properties: { outcome: string; reason?: string };
        };
        steps.push(
          [name.replace("start-", ""), properties.outcome, properties.reason]
            .filter(Boolean)
            .join(" "),
        );
        return {};
      }
      const key = `${method} ${path}`;
      asked.push(key);
      return { data: await answers[key]?.() };
    };
  const client = { GET: ask("GET"), POST: ask("POST"), PATCH: ask("PATCH") };
  const COUNCIL = "PATCH /v1/chapter/affiliations/councils/{linkId}";
  const invited = () => ({
    council_invites: [
      { link_id: "link-1", council_name: "Cyprus-Rhodes IFC", recruits: true },
    ],
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    queryClient.current = createTestQueryClient();
    asked = [];
    steps = [];
    me = { ...CASEY };
    linkMade = false;
    active = null;
    joinUrl.mockImplementation((token) => `https://frapp.example/${token}`);
    shared.mockImplementation(async () => true);
    copying.copy.mockImplementation(async () => true);
    selected.mockImplementation(async (id) => {
      asked.push("select");
      active = id;
      return true;
    });
    answers = {
      "GET /v1/users/me": () => me,
      "PATCH /v1/users/me": () =>
        (me = {
          ...me,
          display_name: "Casey Cartwright",
          first_name: "Casey",
          last_name: "Cartwright",
          name_confirmed_at: "2026-12-23T00:00:00Z",
          display_name_locked: true,
        }),
      "POST /v1/chapters/onboard": () => ({ id: "ch-ktg" }),
      "GET /v1/chapters": () => [],
      "GET /v1/channels": () => CHANNELS,
      "GET /v1/members/me/nickname": () => ({ enabled: false, nickname: null }),
      "GET /v1/activity/needs-you": () => ({ council_invites: [] }),
      "GET /v1/invites/chapter-link/mine": () => ({
        link: linkMade ? { token: "tok-1" } : null,
      }),
      "POST /v1/invites/chapter-link": () => {
        linkMade = true;
        return { token: "tok-1", role: "member" };
      },
    };
    holdFoundingChoice(PICKED);
  });
  afterEach(() => {
    vi.useRealTimers();
    holdFoundingChoice(null);
    onlineManager.setOnline(true);
  });

  const wait = (ms = 0) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });

  async function start(
    choice = PICKED,
    { still = false, offline = false } = {},
  ) {
    const view = renderHook(
      () =>
        useFoundFlow({
          app: "mobile",
          records: true,
          offline,
          start: choice,
          still,
          waits: WAITS,
          photo,
          logo,
          calls,
          copying,
          say,
          go,
        }),
      {
        wrapper: createHookWrapper({
          client,
          queryClient: queryClient.current,
          chapterId: () => active,
          userId: "u-casey",
        }),
      },
    );
    await wait();
    /** The app's session moves on its own, and the provider with it. */
    const settle = async (ms = 0) => {
      await wait(ms);
      view.rerender();
      // What the reads answer lands on ticks of its own.
      for (let tick = 0; tick < 4; tick += 1) await wait(1);
    };
    return {
      ...view,
      flow: () => view.result.current,
      settle,
      beats: async (count: number) => {
        for (let beat = 0; beat < count; beat += 1) await settle(WAITS.beat);
      },
    };
  }
  /** As far as the name step, with a name in its boxes. */
  async function named(choice = PICKED, options = {}) {
    const run = await start(choice, options);
    await wait(WAITS.hang);
    act(() => run.flow().toName());
    if (run.flow().named.asks) {
      act(() => run.flow().named.type("first", "Casey"));
      act(() => run.flow().named.type("last", "Cartwright"));
    }
    return run;
  }
  /** As far as the chapter being ready. */
  async function ready() {
    const run = await named();
    act(() => run.flow().setUp());
    await run.settle();
    await run.beats(4);
    expect(run.flow().step).toBe("ready");
    return run;
  }

  describe("opening the page", () => {
    function open(signedIn: boolean | null) {
      return renderHook(
        (props: { signedIn: boolean | null }) =>
          useFoundingStart(props.signedIn),
        {
          initialProps: { signedIn },
          wrapper: createHookWrapper({
            client,
            queryClient: queryClient.current,
            chapterId: () => active,
            userId: "u-casey",
          }),
        },
      );
    }

    it("starts at once on what was picked", () => {
      const { result } = open(null);
      expect(result.current).toEqual({ to: "flow", start: PICKED });
      expect(asked).toEqual([]);
    });

    it("asks for a chapter where none is picked, and there is none", async () => {
      holdFoundingChoice(null);
      const { result } = open(true);
      expect(result.current).toEqual({ to: null });
      await wait();
      await wait(1);
      expect(result.current).toEqual({ to: "find" });
    });

    it("opens the app for someone who has started theirs", async () => {
      holdFoundingChoice(null);
      // Read before the chapter was made, which asks for it again.
      const { queryKey } = accessibleChaptersQuery(client as never);
      queryClient.current.setQueryData(queryKey, []);
      await queryClient.current.invalidateQueries({ queryKey });
      answers["GET /v1/chapters"] = () => [{ chapter_id: "ch-ktg" }];
      const { result } = open(true);
      expect(result.current).toEqual({ to: null });
      await wait();
      await wait(1);
      expect(result.current).toEqual({ to: "app" });
    });

    it("waits to know who is here, and asks nothing of someone signed out", async () => {
      holdFoundingChoice(null);
      const { result, rerender } = open(null);
      await wait();
      expect(result.current).toEqual({ to: null });
      rerender({ signedIn: false });
      expect(result.current).toEqual({ to: "find" });
      expect(asked).toEqual([]);
    });

    it("leads the same way once it has, whatever is made after", async () => {
      const { result, rerender } = open(true);
      holdFoundingChoice(null);
      answers["GET /v1/chapters"] = () => [{ chapter_id: "ch-ktg" }];
      rerender({ signedIn: true });
      await wait();
      expect(result.current).toEqual({ to: "flow", start: PICKED });
    });
  });

  describe("the room takes it in", () => {
    it("puts a picked chapter's name up, then its pennant, plaque and color", async () => {
      const { flow } = await start();
      expect(flow().step).toBe("hang");
      expect(flow().house).toMatchObject({
        name: "Kappa Tau Gamma",
        school: "",
        plaque: null,
      });
      await wait(WAITS.hang);
      expect(flow().step).toBe("color");
      expect(flow().house).toMatchObject({
        name: "Kappa Tau Gamma",
        school: "Cyprus-Rhodes",
        plaque: { title: "Epsilon Chi", line: "Est. 1919" },
        accent: "#A6192E",
      });
    });

    it("goes on at a tap, and does it once", async () => {
      const { flow } = await start();
      act(() => flow().goOn());
      expect(flow().step).toBe("color");
      act(() => flow().toName());
      act(() => flow().goOn());
      expect(flow().step).toBe("name");
    });

    it("has nothing to hang for one typed in by hand, or where less motion was asked for", async () => {
      const typed = choiceByHand({
        org: "Beta Pi",
        chapter: "",
        school: "Cyprus-Rhodes University",
        archetype: "ifc",
      });
      expect((await start(typed)).flow().step).toBe("color");
      const still = await start(PICKED, { still: true });
      expect(still.flow().step).toBe("color");
    });

    it("hangs a school with no short name by its whole name", async () => {
      const { flow } = await start(
        choiceByHand({
          org: "Beta Pi",
          chapter: "",
          school: "Cyprus-Rhodes University",
          archetype: "ifc",
        }),
      );
      expect(flow().house).toMatchObject({
        school: "Cyprus-Rhodes University",
        plaque: null,
      });
    });
  });

  describe("its color", () => {
    it("offers eight, starting on the chapter's own", async () => {
      const { flow } = await start({
        ...PICKED,
        identity: { ...PICKED.identity, colorAccent: "#123456" },
      });
      expect(flow().dots).toHaveLength(8);
      expect(flow().dots[0]!.hex).toBe("#123456");
      expect(new Set(flow().dots.map(({ hex }) => hex)).size).toBe(8);
    });

    it("offers one gold to a chapter that starts on Frapp's own", async () => {
      const { flow } = await start({
        ...PICKED,
        matchedOrgName: null,
        identity: {
          ...PICKED.identity,
          name: "Zeta Zeta Zeta",
          colorAccent: DEFAULT_CHAPTER_ACCENT,
        },
      });
      expect(flow().dots).toHaveLength(8);
      expect(flow().dots.filter(({ name }) => name === "Gold")).toEqual([
        { name: "Gold", hex: DEFAULT_CHAPTER_ACCENT },
      ]);
    });

    it("goes up on the wall as it is picked, and the dots stay where they are", async () => {
      const { flow } = await start(PICKED, { still: true });
      const before = flow().dots;
      const other = before.find(({ hex }) => hex !== flow().accent)!;
      act(() => flow().pick(other.hex));
      expect(flow().house.accent).toBe(other.hex);
      expect(flow().dots).toBe(before);
      act(() => flow().toName());
      act(() => flow().named.type("first", "Casey"));
      act(() => flow().named.type("last", "Cartwright"));
      const sent = vi.fn(() => ({ id: "ch-ktg" }));
      answers["POST /v1/chapters/onboard"] = sent;
      act(() => flow().setUp());
      await wait();
      expect(sent).toHaveBeenCalledOnce();
      expect(flow().outside).toMatchObject({
        place: "street",
        accent: other.hex,
        letters: "ΚΤΓ",
      });
    });

    it("leaves for Find with the choice kept, to come back with", async () => {
      const { flow } = await start(PICKED, { still: true });
      flow().back!();
      expect(go.toFind).toHaveBeenCalledOnce();
      expect(heldFoundingChoice()).toBe(PICKED);
    });
  });

  describe("setting it up", () => {
    it("saves the name first, then makes the chapter, then opens it here and asks what it has", async () => {
      const run = await named();
      asked = [];
      queryClient.current.setQueryData(CHANNEL_LIST_KEY, [
        { id: "old", name: "old", type: "PUBLIC" },
      ]);
      act(() => run.flow().setUp());
      expect(run.flow().step).toBe("setting-up");
      expect(run.flow().back).toBeNull();
      await run.settle();
      expect(asked.filter((what) => !what.startsWith("GET"))).toEqual([
        "PATCH /v1/users/me",
        "POST /v1/chapters/onboard",
        "select",
        "POST /v1/invites/chapter-link",
      ]);
      // The app's own gate reads this one, and sends whoever has none to Find.
      expect(asked.lastIndexOf("GET /v1/chapters")).toBeGreaterThan(
        asked.indexOf("POST /v1/chapters/onboard"),
      );
      const list = asked.lastIndexOf("GET /v1/channels");
      expect(list).toBeGreaterThan(asked.indexOf("select"));
      expect(logo.send).toHaveBeenCalledOnce();
      expect(photo.send).toHaveBeenCalledOnce();
    });

    it("reads its channels where the app is in the chapter before it hears so", async () => {
      const run = await named();
      let heard: (mine: boolean) => void = () => undefined;
      selected.mockImplementation((id) => {
        asked.push("select");
        active = id;
        return new Promise<boolean>((resolve) => {
          heard = resolve;
        });
      });
      let listed: (channels: typeof CHANNELS) => void = () => undefined;
      answers["GET /v1/channels"] = () =>
        new Promise<typeof CHANNELS>((resolve) => {
          listed = resolve;
        });
      act(() => run.flow().setUp());
      await run.settle();
      expect(asked).toContain("GET /v1/channels");
      await act(async () => heard(true));
      await act(async () => listed(CHANNELS));
      await run.settle(WAITS.beat);
      expect(run.flow().rows[1]).toMatchObject({
        words: "3 channels",
        state: "done",
      });
      expect(asked.filter((what) => what === "GET /v1/channels")).toHaveLength(
        1,
      );
    });

    it("never leaves the app to take a list from before there was a chapter", async () => {
      const run = await named();
      answers["GET /v1/chapters"] = () =>
        asked.includes("POST /v1/chapters/onboard") ? never() : [];
      act(() => run.flow().setUp());
      await run.settle();
      const { queryKey } = accessibleChaptersQuery(client as never);
      const list = queryClient.current.getQueryState(queryKey)!;
      expect(
        membershipsRead({
          data: list.data as never[],
          isError: list.status === "error",
          fetchStatus: list.fetchStatus,
        }),
      ).toEqual({ data: undefined, failed: false });
    });

    it("ticks each thing off when it is there, the room gaining something for each", async () => {
      const run = await named();
      let made: (chapter: { id: string }) => void = () => undefined;
      answers["POST /v1/chapters/onboard"] = () =>
        new Promise<{ id: string }>((resolve) => {
          made = resolve;
        });
      act(() => run.flow().setUp());
      await run.settle(WAITS.beat * 5);
      const states = () => run.flow().rows.map(({ state }) => state);
      // Nothing is ticked for having waited.
      expect(states()).toEqual(["doing", "doing", "doing"]);
      expect(run.flow().rows.map(({ words }) => words)).toEqual([
        "Casey Cartwright, President",
        "Channels",
        "Invite link",
      ]);
      expect(run.flow().house.things).toEqual([]);

      made({ id: "ch-ktg" });
      await run.settle();
      expect(states()).toEqual(["done", "doing", "doing"]);
      expect(run.flow().house.things).toEqual(["rug"]);
      await run.settle(WAITS.beat);
      expect(states()).toEqual(["done", "done", "doing"]);
      expect(run.flow().rows[1]).toMatchObject({
        words: "3 channels",
        spoken: "3 channels, Done",
      });
      await run.settle(WAITS.beat);
      expect(states()).toEqual(["done", "done", "done"]);
      expect(run.flow().step).toBe("setting-up");
      await run.settle(WAITS.beat);
      expect(run.flow().step).toBe("ready");
      expect(run.flow().house).toMatchObject({ light: 1, frames: true });
    });

    it("doesn't keep the founder for a read that never answers", async () => {
      answers["POST /v1/invites/chapter-link"] = never;
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      await run.settle(WAITS.longest - 100);
      expect(run.flow().step).toBe("setting-up");
      expect(run.flow().rows[2]!.state).toBe("doing");
      // It says so before it goes on.
      await run.settle(100);
      await run.settle(WAITS.beat);
      expect(run.flow().rows[2]).toMatchObject({
        state: "missed",
        spoken: "Invite link, Not ready yet",
      });
      expect(run.flow().step).toBe("setting-up");
      await run.settle(WAITS.beat);
      expect(run.flow().step).toBe("ready");
    });

    it("goes on past a read that failed, and says it isn't there yet", async () => {
      answers["GET /v1/channels"] = refuses({ statusCode: 500 });
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      await run.settle(WAITS.beat);
      expect(run.flow().rows[1]).toMatchObject({
        state: "missed",
        spoken: "Channels, Not ready yet",
      });
      await run.beats(2);
      expect(run.flow().step).toBe("ready");
      // With no channel to name, the app opens where it opens.
      run.flow().back!();
      expect(go.intoApp).toHaveBeenCalledWith(null);
    });

    it("makes nothing when leaving the chapter they are in is turned down", async () => {
      const run = await named();
      calls.mayLeave = async () => false;
      act(() => run.flow().setUp());
      await run.settle();
      expect(run.flow().step).toBe("name");
      expect(steps).not.toContain("open-chapter reached");
      delete calls.mayLeave;
      act(() => run.flow().setUp());
      await run.settle();
      expect(
        asked.filter((what) => what === "POST /v1/chapters/onboard"),
      ).toHaveLength(1);
    });

    it("makes one chapter for a double tap", async () => {
      const run = await named();
      act(() => {
        run.flow().setUp();
        run.flow().setUp();
      });
      await run.settle();
      expect(
        asked.filter((what) => what === "POST /v1/chapters/onboard"),
      ).toHaveLength(1);
    });

    it("goes back to the name step when the name isn't saved, with no chapter made", async () => {
      answers["PATCH /v1/users/me"] = refuses({ statusCode: 500 });
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      expect(run.flow().step).toBe("name");
      expect(run.flow().named).toMatchObject({
        asks: true,
        name: { first: "Casey", last: "Cartwright" },
      });
      expect(run.flow().named.failure).not.toBeNull();
      expect(asked).not.toContain("POST /v1/chapters/onboard");
    });

    it("answers at once with no connection, on the step they are on", async () => {
      const run = await named();
      asked = [];
      onlineManager.setOnline(false);
      act(() => run.flow().setUp());
      expect(run.flow().step).toBe("name");
      expect(say).toHaveBeenCalledExactlyOnceWith(
        "Couldn't set up the chapter. No connection.",
        "found-flow: set up failed",
      );
      expect(asked).toEqual([]);
      expect(steps.slice(-2)).toEqual([
        "open-chapter reached",
        "open-chapter failed offline",
      ]);
      onlineManager.setOnline(true);
      act(() => run.flow().setUp());
      await run.settle();
      expect(asked).toContain("POST /v1/chapters/onboard");
    });

    it("comes back from a connection lost under it, though the web's reads wait for one", async () => {
      queryClient.current.setDefaultOptions({ queries: { retry: 3 } });
      const run = await named();
      const lost = refuses({});
      Object.assign(answers, {
        "PATCH /v1/users/me": () => {
          onlineManager.setOnline(false);
          return lost();
        },
        "GET /v1/chapters": lost,
      });
      act(() => run.flow().setUp());
      await run.settle();
      expect(run.flow().step).toBe("name");
      expect(run.flow().named.failure).not.toBeNull();
      expect(steps.at(-1)).toBe("open-chapter failed offline");
    });

    it("keeps the saved name when the chapter isn't made, and one press tries again", async () => {
      answers["POST /v1/chapters/onboard"] = refuses({ statusCode: 500 });
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      expect(run.flow().step).toBe("name");
      expect(run.flow().named).toMatchObject({
        asks: false,
        shown: "Casey Cartwright",
        ready: true,
      });
      expect(run.flow().failure).toMatchObject({ retry: true });
      expect(heldFoundingChoice()).toBe(PICKED);

      answers["POST /v1/chapters/onboard"] = () => ({ id: "ch-ktg" });
      asked = [];
      act(() => run.flow().tryAgain());
      expect(run.flow().failure).toBeNull();
      await run.settle();
      await run.beats(4);
      expect(run.flow().step).toBe("ready");
      // The name was theirs already.
      expect(asked).not.toContain("PATCH /v1/users/me");
      expect(heldFoundingChoice()).toBeNull();
    });

    it("asks nothing of someone whose name is theirs already", async () => {
      me = { ...RUSTY };
      const run = await named();
      expect(run.flow().named).toMatchObject({
        asks: false,
        shown: "Rusty Cartwright",
      });
      act(() => run.flow().setUp());
      await run.settle();
      expect(asked).not.toContain("PATCH /v1/users/me");
      expect(run.flow().rows[0]!.words).toBe("Rusty Cartwright, President");
    });

    it("makes no second chapter for someone who got one meanwhile, and goes into the app", async () => {
      const run = await named();
      answers["GET /v1/chapters"] = () => [{ chapter_id: "ch-other" }];
      act(() => run.flow().setUp());
      await run.settle();
      expect(go.intoApp).toHaveBeenCalledExactlyOnceWith(null);
      expect(asked).not.toContain("POST /v1/chapters/onboard");
      expect(heldFoundingChoice()).toBeNull();
    });

    it("makes it for someone who was in another space when they came (#9071)", async () => {
      const theirs = [{ chapter_id: "council-1" }];
      queryClient.current.setQueryData(
        accessibleChaptersQuery(client as never).queryKey,
        theirs as never,
      );
      answers["GET /v1/chapters"] = () => theirs;
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      expect(asked).toContain("POST /v1/chapters/onboard");
      expect(go.intoApp).not.toHaveBeenCalled();
    });

    it("lets the API answer a try after one that was lost on the way back", async () => {
      answers["POST /v1/chapters/onboard"] = refuses({ statusCode: 502 });
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      // It was made after all, and is what the same ask is answered with.
      answers["GET /v1/chapters"] = () => [{ chapter_id: "ch-ktg" }];
      answers["POST /v1/chapters/onboard"] = () => ({ id: "ch-ktg" });
      act(() => run.flow().tryAgain());
      await run.settle();
      await run.beats(4);
      expect(run.flow().step).toBe("ready");
    });

    it("makes it when the chapters they have can't be read", async () => {
      const run = await named();
      answers["GET /v1/chapters"] = refuses({ statusCode: 500 });
      act(() => run.flow().setUp());
      await run.settle();
      expect(asked).toContain("POST /v1/chapters/onboard");
    });

    it("goes into the app when the page was left while it was being made", async () => {
      const run = await named();
      act(() => run.flow().setUp());
      run.unmount();
      await wait();
      expect(asked).toContain("select");
      expect(photo.send).toHaveBeenCalledOnce();
      expect(go.intoApp).toHaveBeenCalledExactlyOnceWith(null);
    });

    it("goes back to Find when someone else started it meanwhile, and says so", async () => {
      answers["POST /v1/chapters/onboard"] = refuses({
        statusCode: 409,
        code: "chapter.already_on_frapp",
      });
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      expect(go.toFind).toHaveBeenCalledOnce();
      expect(heldFoundingChoice()).toBeNull();
      expect(say).toHaveBeenCalledExactlyOnceWith(
        START_WORDS.justOpened,
        "found-flow: already on Frapp",
      );
      expect(selected).not.toHaveBeenCalled();
    });

    it.each([
      ["can't be opened here", async () => false],
      ["can't be reached", () => Promise.reject(new Error("offline"))],
    ])("leaves for the app when the chapter %s", async (_, answer) => {
      selected.mockImplementation(answer);
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      expect(go.intoApp).toHaveBeenCalledExactlyOnceWith(null);
      expect(heldFoundingChoice()).toBeNull();
      expect(logo.send).not.toHaveBeenCalled();
    });
  });

  describe("a council that invited the chapter before it was here (#9071)", () => {
    beforeEach(() => {
      answers["GET /v1/activity/needs-you"] = invited;
      answers[COUNCIL] = () => ({});
    });
    /** As far as the question. */
    async function asking() {
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      await run.beats(4);
      expect(run.flow().step).toBe("council");
      return run;
    }

    it("asks once, and its flag goes up with the yes", async () => {
      const run = await asking();
      expect(run.flow().council).toMatchObject({
        title: "Join Cyprus-Rhodes IFC?",
      });
      expect(run.flow().house.council).toBeNull();
      act(() => run.flow().council!.join());
      expect(run.flow().step).toBe("ready");
      expect(run.flow().house.council).toBe("Cyprus-Rhodes IFC");
      await run.settle();
      expect(asked).toContain(COUNCIL);
      expect(say).not.toHaveBeenCalled();
      expect(run.flow().house.council).toBe("Cyprus-Rhodes IFC");
      expect(steps.filter((step) => step.startsWith("join-council"))).toEqual([
        "join-council reached",
        "join-council finished",
      ]);
    });

    it("takes the flag down and says so when it didn't save", async () => {
      answers[COUNCIL] = refuses({ statusCode: 500 });
      const run = await asking();
      act(() => run.flow().council!.join());
      await run.settle();
      expect(run.flow().step).toBe("ready");
      expect(run.flow().house.council).toBeNull();
      expect(say).toHaveBeenCalledExactlyOnceWith(
        expect.any(String),
        "found-flow: join council failed",
      );
      expect(steps).toContain("join-council failed server");
    });

    it.each([
      [
        "Not now",
        (flow: ReturnType<typeof useFoundFlow>) => flow.council!.notNow(),
      ],
      ["Back", (flow: ReturnType<typeof useFoundFlow>) => flow.back!()],
    ])("answers nothing on %s", async (_, leave) => {
      const run = await asking();
      act(() => leave(run.flow()));
      await run.settle();
      expect(run.flow().step).toBe("ready");
      expect(run.flow().house.council).toBeNull();
      expect(asked).not.toContain(COUNCIL);
      expect(go.intoApp).not.toHaveBeenCalled();
    });

    it.each([
      ["never answers", never, WAITS.longest],
      ["can't be read", refuses({ statusCode: 500 }), 0],
    ])("isn't kept from ready by a read that %s", async (_, answer, wait) => {
      answers["GET /v1/activity/needs-you"] = answer;
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      await run.settle(wait);
      await run.beats(4);
      expect(run.flow().step).toBe("ready");
    });
  });

  describe("ready", () => {
    it("goes in at the chapter's general, from Later or from Back", async () => {
      const run = await ready();
      run.flow().enter();
      run.flow().back!();
      expect(go.intoApp.mock.calls).toEqual([["c-gen"], ["c-gen"]]);
    });

    it("shares what the founder says with the link after it, then goes in", async () => {
      const run = await ready();
      act(() => run.flow().invite());
      expect(run.flow()).toMatchObject({
        step: "share",
        from: "Casey",
        message: START_WORDS.shareMessage("Kappa Tau Gamma"),
        hasLink: true,
      });
      act(() => run.flow().typeMessage("Everyone in here:"));
      act(() => run.flow().share());
      await run.settle();
      expect(shared).toHaveBeenCalledExactlyOnceWith(
        "Everyone in here: https://frapp.example/tok-1",
      );
      expect(go.intoApp).toHaveBeenCalledExactlyOnceWith("c-gen");
    });

    it("stays where the share sheet was closed, with what was typed, and goes back to ready", async () => {
      shared.mockImplementation(async () => false);
      const run = await ready();
      act(() => run.flow().invite());
      act(() => run.flow().typeMessage("Everyone in here:"));
      act(() => run.flow().share());
      await run.settle();
      expect(go.intoApp).not.toHaveBeenCalled();
      expect(run.flow()).toMatchObject({ step: "share", sharing: false });
      act(() => run.flow().back!());
      expect(run.flow().step).toBe("ready");
      act(() => run.flow().invite());
      expect(run.flow().message).toBe("Everyone in here:");
    });

    it("says it when the share sheet doesn't open, until something else is done about it", async () => {
      shared.mockImplementation(() => Promise.reject(new Error("no sheet")));
      const run = await ready();
      const failure = { line: START_WORDS.shareFailed, retry: false };
      act(() => run.flow().invite());
      act(() => run.flow().share());
      await run.settle();
      expect(run.flow()).toMatchObject({
        step: "share",
        sharing: false,
        failure,
        failureTrack: "found-flow: share failed",
      });
      act(() => run.flow().back!());
      act(() => run.flow().invite());
      expect(run.flow().failure).toBeNull();

      act(() => run.flow().share());
      await run.settle();
      expect(run.flow().failure).toEqual(failure);
      act(() => run.flow().copy());
      await run.settle();
      expect(run.flow().failure).toBeNull();
    });

    it("goes in once a copied link has said so, and its Back goes in too", async () => {
      const run = await ready();
      act(() => run.flow().invite());
      act(() => run.flow().copy());
      await run.settle();
      expect(copying.copy).toHaveBeenCalledWith(
        "https://frapp.example/tok-1",
        expect.any(Function),
        "Copy chapter link",
      );
      expect(go.intoApp).not.toHaveBeenCalled();
      // Writing something else is staying.
      act(() => run.flow().typeMessage("Everyone"));
      await run.settle(WAITS.copied);
      expect(go.intoApp).not.toHaveBeenCalled();
      run.flow().back!();
      expect(go.intoApp).toHaveBeenCalledOnce();
      act(() => run.flow().copy());
      await run.settle();
      await run.settle(WAITS.copied);
      expect(go.intoApp).toHaveBeenCalledTimes(2);
    });

    it("counts a refused copy as nothing sent", async () => {
      copying.copy.mockImplementation(async () => false);
      const run = await ready();
      act(() => run.flow().invite());
      act(() => run.flow().copy());
      await run.settle(WAITS.copied);
      expect(go.intoApp).not.toHaveBeenCalled();
      act(() => run.flow().back!());
      expect(run.flow().step).toBe("ready");
    });

    it("says a link that couldn't be made where it is needed, and makes it on another try", async () => {
      answers["POST /v1/invites/chapter-link"] = refuses({ statusCode: 500 });
      const run = await ready();
      expect(run.flow().failure).toBeNull();
      act(() => run.flow().invite());
      expect(run.flow().failure).toEqual({
        line: START_WORDS.linkFailed,
        retry: true,
      });
      act(() => run.flow().share());
      act(() => run.flow().copy());
      expect(shared).not.toHaveBeenCalled();
      expect(copying.copy).not.toHaveBeenCalled();

      answers["POST /v1/invites/chapter-link"] = () => {
        linkMade = true;
        return { token: "tok-1", role: "member" };
      };
      act(() => run.flow().tryAgain());
      await run.settle();
      expect(run.flow()).toMatchObject({ failure: null, hasLink: true });
    });

    it("says a link this build can't write, with nothing to try again", async () => {
      joinUrl.mockImplementation(() => {
        throw new Error("http: origin");
      });
      const run = await ready();
      act(() => run.flow().invite());
      expect(run.flow().failure).toEqual({
        line: START_WORDS.linkFailed,
        retry: false,
      });
      expect(run.flow().hasLink).toBe(false);
    });
  });

  describe("what is recorded", () => {
    it("follows the look and the chapter, once each", async () => {
      const run = await ready();
      expect(steps).toEqual([
        "choose-look reached",
        "choose-look finished",
        "open-chapter reached",
        "open-chapter finished",
      ]);
      run.unmount();
    });

    it("counts another try as another attempt, never another look", async () => {
      answers["POST /v1/chapters/onboard"] = refuses({ statusCode: 500 });
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      act(() => run.flow().back!());
      expect(run.flow().step).toBe("color");
      act(() => run.flow().toName());
      act(() => run.flow().setUp());
      await run.settle();
      expect(steps).toEqual([
        "choose-look reached",
        "choose-look finished",
        "open-chapter reached",
        "open-chapter failed server",
        "open-chapter reached",
        "open-chapter failed server",
      ]);
    });

    it("has the press, and why, when the name isn't saved", async () => {
      answers["PATCH /v1/users/me"] = refuses({ statusCode: 500 });
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      expect(steps.slice(-2)).toEqual([
        "open-chapter reached",
        "open-chapter failed server",
      ]);
    });

    it("says why: someone else had it, or the phone was offline", async () => {
      answers["POST /v1/chapters/onboard"] = refuses({
        statusCode: 409,
        code: "chapter.already_on_frapp",
      });
      const first = await named();
      act(() => first.flow().setUp());
      await first.settle();
      expect(steps.at(-1)).toBe("open-chapter failed already_on_frapp");

      answers["POST /v1/chapters/onboard"] = refuses({});
      me = { ...CASEY };
      const second = await named(PICKED, { offline: true });
      act(() => second.flow().setUp());
      await second.settle();
      expect(steps.at(-1)).toBe("open-chapter failed offline");
    });

    it("counts a chapter that is made as made, whether or not it opens here", async () => {
      selected.mockImplementation(async () => false);
      const run = await named();
      act(() => run.flow().setUp());
      await run.settle();
      expect(steps.at(-1)).toBe("open-chapter finished");
    });
  });
});
