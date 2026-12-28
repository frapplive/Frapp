import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HouseView } from "@repo/house-scene/view";

const state = vi.hoisted(() => ({
  params: new URLSearchParams(),
  session: "signed-in" as string,
  me: {} as Record<string, unknown>,
  active: null as string | null,
  link: null as { token: string } | null,
  councils: [] as unknown[],
  decide: vi.fn<(answer: unknown) => Promise<unknown>>(),
  house: null as unknown,
  chapters: {} as Record<string, unknown>,
  replace: vi.fn(),
  toast: vi.fn(),
  down: vi.fn(),
  onboard: vi.fn<(body: unknown) => Promise<unknown>>(),
  sendPhoto: vi.fn(async () => undefined),
  sendLogo: vi.fn<(logo: unknown) => Promise<unknown>>(),
}));

vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({ replace: state.replace }),
  useSearchParams: () => state.params,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentUser: () => ({ data: state.me, isError: false }),
  useUpdateUser: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/hooks/use-nickname", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOwnNickname: () => ({ data: undefined }),
  useSetOwnNickname: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOnboardChapter: () => ({ mutateAsync: state.onboard }),
  useListChapters: () => state.chapters,
  useUploadChapterLogo: () => ({ mutateAsync: state.sendLogo }),
  accessibleChaptersQuery: () => ({
    queryKey: ["chapters"],
    queryFn: async () => [],
  }),
}));
vi.mock(
  "../../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useActiveChapterId: () => state.active,
    useFrappClient: () => ({}),
  }),
);
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChannels: ({ enabled }: { enabled: boolean }) => ({
    data: enabled
      ? [
          { id: "c-ann", name: "announcements", type: "PUBLIC" },
          { id: "c-gen", name: "general", type: "PUBLIC" },
        ]
      : undefined,
    isPending: !enabled,
    isSuccess: enabled,
  }),
}));
vi.mock("@repo/hooks/use-invites", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyChapterLinkShare: ({ enabled }: { enabled: boolean }) => ({
    data: enabled ? state.link : undefined,
    isSuccess: enabled,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useCreateChapterLink: () => ({
    mutate: vi.fn(),
    isError: false,
    isPending: true,
    isSuccess: false,
  }),
}));
vi.mock("@repo/hooks/needs-you", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNeedsYouRead: ({ enabled }: { enabled: boolean }) => ({
    data: enabled ? { council_invites: state.councils } : undefined,
    isPending: !enabled,
  }),
}));
vi.mock("@repo/hooks/use-council-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDecideChapterCouncil: () => ({ mutateAsync: state.decide }),
}));
vi.mock("@repo/hooks/use-start-funnel", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useStartFunnel: () => () => true,
}));
vi.mock("@/lib/auth/select-chapter", () => ({
  useSelectChapter: () => async (id: string) => {
    state.active = id;
    return true;
  },
}));
vi.mock("@/lib/downscale-image", () => ({
  downscaleImage: async (image: unknown) => image,
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("../use-start-session", () => ({
  useStartSession: () => ({ state: state.session }),
}));
vi.mock("../held-photo", () => ({
  useHeldPhoto: () => ({
    picking: false,
    print: null,
    picked: false,
    pick: vi.fn(),
    send: state.sendPhoto,
    input: null,
  }),
}));
// The drawing says nothing; what it was asked to show is kept.
vi.mock("../../house/house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: (view: unknown) => {
    state.house = view;
    return { arrived: true, hurry: () => undefined };
  },
  useHouseStage: () => "up",
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    state.toast,
    state.down,
  ),
}));

import {
  choiceFromDirectoryRow,
  holdFoundingChoice,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { timing } from "@repo/theme/tokens";
import { COUNCIL_INVITE_WORDS, START_WORDS } from "@repo/validation";
import { HOME_PATH } from "../../routes";
import { chatAddress } from "../../shell/open-channel";
import { FoundPage } from "./found-page";

const KTG = "Kappa Tau Gamma";
const PICKED = choiceFromDirectoryRow(
  {
    id: "dir-ktg",
    org_letters: "ΚΤΓ",
    org_name: KTG,
    archetype: "ifc",
    chapter_designation: "Epsilon Chi",
    university: "Cyprus-Rhodes University",
    university_short: "Cyprus-Rhodes",
    founded_year: 1919,
    default_colors: { accent: "#A6192E" },
    website: null,
    on_frapp: false,
  } as never,
  null,
);
const GENERAL = chatAddress("c-gen");

/**
 * The web's screens for starting a chapter. Which step comes when, what is
 * asked of the API and how each failure goes is `use-found-flow.spec.ts`'s:
 * here is that each is drawn and wired, and what only a browser has: an
 * address, its own Back, its files, and a share sheet that may not be there.
 */
describe("starting a chapter on the web", () => {
  const house = () => state.house as HouseView;
  const button = (name: string) => screen.getByRole("button", { name });
  const wait = (ms = 0) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  const press = async (name: string) => {
    fireEvent.click(button(name));
    await wait();
  };
  function draw(choice: FoundingChoice | null = PICKED) {
    holdFoundingChoice(choice);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FoundPage />
      </QueryClientProvider>,
    );
  }
  /** As far as the chapter being made. */
  async function setUp() {
    draw();
    await wait(timing.chapterHangs);
    await press(START_WORDS.continue);
    await press(START_WORDS.setUpNamed(KTG));
  }
  async function ready() {
    await setUp();
    for (let beat = 0; beat < 5; beat += 1) await wait(timing.setUpBeat);
    screen.getByRole("heading", { name: START_WORDS.isReady(KTG) });
  }
  /** The browser's own Back: jsdom moves a turn later. */
  async function pressBack() {
    vi.useRealTimers();
    await act(async () => {
      const moved = new Promise((done) =>
        window.addEventListener("popstate", done, { once: true }),
      );
      window.history.back();
      await moved;
    });
    vi.useFakeTimers();
  }
  const canShare = (share: unknown) =>
    Object.defineProperty(navigator, "share", {
      value: share,
      configurable: true,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    window.history.replaceState(null, "");
    state.params = new URLSearchParams();
    state.session = "signed-in";
    state.active = null;
    state.chapters = { data: [], isPending: false, isFetching: false };
    state.link = { token: "tok-1" };
    state.councils = [];
    state.decide.mockResolvedValue({});
    state.me = {
      id: "u-casey",
      display_name: "Casey Cartwright",
      first_name: "Casey",
      last_name: "Cartwright",
      name_confirmed_at: "2026-11-01T00:00:00Z",
      display_name_locked: true,
      avatar_url: null,
    };
    state.onboard.mockResolvedValue({ id: "ch-ktg" });
    state.sendLogo.mockResolvedValue({});
    URL.createObjectURL = vi.fn(() => "blob:logo");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    holdFoundingChoice(null);
    Reflect.deleteProperty(navigator, "share");
  });

  describe("with nothing to start", () => {
    it("is Find's to ask, with the chapter the link names", () => {
      draw(null);
      expect(state.replace).toHaveBeenLastCalledWith("/join");
      cleanup();
      state.params = new URLSearchParams({ chapter: "Kappa Tau & Gamma" });
      draw(null);
      expect(state.replace).toHaveBeenLastCalledWith(
        "/join?chapter=Kappa%20Tau%20%26%20Gamma",
      );
    });

    it("is the app's for someone who has a chapter: a reload, Back or another tab", () => {
      const opening = () => {
        draw(null);
        expect(state.replace).not.toHaveBeenCalled();
        expect(house()).toMatchObject({ place: "room", name: "" });
        expect(screen.queryAllByRole("button")).toEqual([]);
        cleanup();
      };
      // Before it is known who is here, and then whether they have one.
      state.session = "checking";
      opening();
      state.session = "signed-in";
      state.chapters = { data: undefined, isPending: true, isFetching: true };
      opening();
      state.chapters = { data: [{ id: "ch-ktg" }], isPending: false };
      state.params = new URLSearchParams({ chapter: KTG });
      draw(null);
      expect(state.replace).toHaveBeenCalledExactlyOnceWith(HOME_PATH);
    });

    it("signs in a session that ended first, and comes back here", () => {
      state.session = "signed-out";
      draw();
      expect(state.replace).toHaveBeenCalledExactlyOnceWith(
        "/sign-in?redirectTo=%2Ffound",
      );
      expect(screen.queryAllByRole("button")).toEqual([]);
    });
  });

  it("starts a chapter, from its color to its general", async () => {
    draw();
    expect(house()).toMatchObject({ name: KTG, school: "" });
    await wait(timing.chapterHangs);
    screen.getByRole("heading", { name: START_WORDS.colorTitle });
    expect(house()).toMatchObject({ school: "Cyprus-Rhodes" });

    // One stop for the keyboard, and the arrows go round.
    const dots = screen.getAllByRole("radio");
    expect(dots.map((dot) => dot.tabIndex)).toEqual([
      0, -1, -1, -1, -1, -1, -1, -1,
    ]);
    fireEvent.keyDown(dots[0]!, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(dots[7]);
    expect(dots[7]!.getAttribute("aria-checked")).toBe("true");
    expect(house().accent).not.toBe(PICKED.identity.colorAccent);
    fireEvent.click(dots[2]!);
    expect(dots[2]!.getAttribute("aria-checked")).toBe("true");

    await press(START_WORDS.continue);
    screen.getByText("Casey Cartwright");
    screen.getByRole("link", { name: START_WORDS.terms.terms });
    expect(house().you).toMatchObject({ initials: "CC", waiting: false });

    await press(START_WORDS.setUpNamed(KTG));
    screen.getByRole("heading", { name: START_WORDS.settingUp(KTG) });
    expect(screen.queryAllByRole("button")).toEqual([]);
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]!.textContent).toMatch(/^Casey Cartwright, President, /);

    for (let beat = 0; beat < 5; beat += 1) await wait(timing.setUpBeat);
    screen.getByRole("heading", { name: START_WORDS.isReady(KTG) });
    expect(house()).toMatchObject({ frames: true, light: 1 });
    expect(state.sendPhoto).toHaveBeenCalledOnce();
    expect(state.sendLogo).not.toHaveBeenCalled();
    await press(START_WORDS.later);
    expect(state.replace).toHaveBeenCalledExactlyOnceWith(GENERAL);
  });

  it("says a chapter that wasn't made, for as long as it wasn't", async () => {
    state.onboard.mockRejectedValueOnce({ statusCode: 500 });
    await setUp();
    expect(state.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        line: expect.stringContaining(START_WORDS.setUpFailed),
        track: "found-flow: set up failed",
      }),
    );
    const { retry } = state.toast.mock.lastCall![0] as { retry: () => void };
    expect(state.down).not.toHaveBeenCalled();
    act(retry);
    expect(state.down).toHaveBeenCalledOnce();
    screen.getByRole("heading", { name: START_WORDS.settingUp(KTG) });
  });

  describe("a council that invited it (#9071)", () => {
    const IFC = "Cyprus-Rhodes IFC";
    beforeEach(() => {
      state.councils = [
        { link_id: "link-1", council_name: IFC, recruits: true },
      ];
    });
    async function asked() {
      await setUp();
      for (let beat = 0; beat < 5; beat += 1) await wait(timing.setUpBeat);
      screen.getByRole("heading", { name: COUNCIL_INVITE_WORDS.title(IFC) });
      screen.getByText(COUNCIL_INVITE_WORDS.sees(true));
    }

    it("is joined with one press, and its flag goes up", async () => {
      await asked();
      expect(house().council).toBeNull();
      await press(COUNCIL_INVITE_WORDS.join);
      expect(state.decide).toHaveBeenCalledExactlyOnceWith({
        linkId: "link-1",
        status: "accepted",
      });
      screen.getByRole("heading", { name: START_WORDS.isReady(KTG) });
      expect(house().council).toBe(IFC);
    });

    it("is left for later by Not now, and by the browser's Back", async () => {
      await asked();
      await press(COUNCIL_INVITE_WORDS.later);
      screen.getByRole("heading", { name: START_WORDS.isReady(KTG) });
      cleanup();
      state.active = null;
      await asked();
      await pressBack();
      screen.getByRole("heading", { name: START_WORDS.isReady(KTG) });
      expect(state.decide).not.toHaveBeenCalled();
      expect(state.replace).not.toHaveBeenCalled();
      expect(house().council).toBeNull();
    });
  });

  describe("its logo", () => {
    const logo = new File(["1234"], "logo.png", { type: "image/png" });
    const choose = async (file: File) => {
      fireEvent.change(screen.getByLabelText(START_WORDS.addLogo), {
        target: { files: [file] },
      });
      await wait();
    };

    it("stays in the browser until there is a chapter to send it to", async () => {
      draw();
      await wait(timing.chapterHangs);
      await choose(logo);
      button(START_WORDS.changeLogo);
      expect(state.sendLogo).not.toHaveBeenCalled();
      await press(START_WORDS.continue);
      await press(START_WORDS.setUpNamed(KTG));
      expect(state.sendLogo).toHaveBeenCalledExactlyOnceWith({
        body: logo,
        filename: "logo.png",
        contentType: "image/png",
      });
      expect(state.toast).not.toHaveBeenCalled();
    });

    it("says why one can't be used, and why one didn't go up, holding nothing back", async () => {
      state.sendLogo.mockRejectedValue(new Error("offline"));
      draw();
      await wait(timing.chapterHangs);
      await choose(new File(["notes"], "notes.txt", { type: "text/plain" }));
      expect(state.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({ track: "found-page: logo refused" }),
      );
      button(START_WORDS.addLogo);
      await choose(logo);
      await press(START_WORDS.continue);
      await press(START_WORDS.setUpNamed(KTG));
      for (let beat = 0; beat < 5; beat += 1) await wait(timing.setUpBeat);
      expect(state.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({ line: START_WORDS.logoFailed }),
      );
      screen.getByRole("heading", { name: START_WORDS.isReady(KTG) });
    });
  });

  describe("going back", () => {
    it("is a page back from its color, to the Find that opened it", async () => {
      const back = vi.spyOn(window.history, "back").mockReturnValue();
      draw();
      await wait(timing.chapterHangs);
      await press(START_WORDS.back);
      expect(back).toHaveBeenCalledOnce();
      expect(state.replace).not.toHaveBeenCalled();
      back.mockRestore();
    });

    it("is a step back by the browser's own, from the name to the color", async () => {
      draw();
      await wait(timing.chapterHangs);
      await press(START_WORDS.continue);
      await pressBack();
      screen.getByRole("heading", { name: START_WORDS.colorTitle });
    });

    it("does nothing while the chapter is being made, and goes into it after", async () => {
      let made: (chapter: unknown) => void = () => undefined;
      state.onboard.mockReturnValueOnce(
        new Promise((answer) => {
          made = answer;
        }),
      );
      await setUp();
      for (let presses = 0; presses < 2; presses += 1) {
        await pressBack();
        screen.getByRole("heading", { name: START_WORDS.settingUp(KTG) });
      }
      made({ id: "ch-ktg" });
      await wait();
      for (let beat = 0; beat < 5; beat += 1) await wait(timing.setUpBeat);
      expect(screen.queryByRole("button", { name: START_WORDS.back })).toBe(
        null,
      );
      expect(state.replace).not.toHaveBeenCalled();
      await pressBack();
      expect(state.replace).toHaveBeenCalledExactlyOnceWith(GENERAL);
    });
  });

  describe("inviting the members", () => {
    const LINK = /\/join\?token=tok-1$/;
    const copies = vi.fn<(text: string) => Promise<void>>();
    beforeEach(() => {
      copies.mockReset().mockResolvedValue();
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: copies },
        configurable: true,
      });
    });

    it("opens the browser's share sheet with the message and the link, and stays when it is closed", async () => {
      const share = vi
        .fn()
        .mockRejectedValueOnce(new DOMException("closed", "AbortError"))
        .mockResolvedValueOnce(undefined);
      canShare(share);
      await ready();
      await press(START_WORDS.inviteMembers);
      expect(screen.getByRole("main").textContent).toContain(
        START_WORDS.invited("Casey", KTG),
      );
      fireEvent.change(screen.getByLabelText(START_WORDS.messageLabel), {
        target: { value: "Everyone in here:" },
      });
      await press(START_WORDS.shareLink);
      expect(share).toHaveBeenLastCalledWith({
        text: expect.stringMatching(
          /^Everyone in here: https?:\/\/\S+\/join\?token=tok-1$/,
        ),
      });
      expect(state.toast).not.toHaveBeenCalled();
      expect(state.replace).not.toHaveBeenCalled();
      await press(START_WORDS.shareLink);
      expect(state.replace).toHaveBeenCalledExactlyOnceWith(GENERAL);
    });

    it("says a share sheet that broke, until the link is copied instead", async () => {
      canShare(vi.fn().mockRejectedValue(new Error("no sheet")));
      await ready();
      await press(START_WORDS.inviteMembers);
      await press(START_WORDS.shareLink);
      expect(state.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({ line: START_WORDS.shareFailed }),
      );
      expect(state.down).not.toHaveBeenCalled();
      await press(START_WORDS.copyLink);
      expect(state.down).toHaveBeenCalledOnce();
      button(START_WORDS.copied);
    });

    it("copies the link where the browser has no share sheet, says so, then goes in", async () => {
      await ready();
      await press(START_WORDS.inviteMembers);
      expect(screen.queryByLabelText(START_WORDS.messageLabel)).toBe(null);
      expect(
        screen.queryByRole("button", { name: START_WORDS.shareLink }),
      ).toBe(null);
      await press(START_WORDS.copyLink);
      expect(copies).toHaveBeenCalledExactlyOnceWith(
        expect.stringMatching(LINK),
      );
      button(START_WORDS.copied);
      expect(state.replace).not.toHaveBeenCalled();
      await wait(timing.copiedThenIn);
      expect(state.replace).toHaveBeenCalledExactlyOnceWith(GENERAL);
    });

    it("holds it until there is a link, saying why", async () => {
      state.link = null;
      await setUp();
      await wait(timing.setUpLongest);
      for (let beat = 0; beat < 5; beat += 1) await wait(timing.setUpBeat);
      await press(START_WORDS.inviteMembers);
      await press(START_WORDS.copyLink);
      expect(copies).not.toHaveBeenCalled();
      expect(button(START_WORDS.copyLink).getAttribute("aria-disabled")).toBe(
        "true",
      );
      expect(screen.getAllByText(START_WORDS.linkNotReady)).not.toEqual([]);
    });
  });
});
