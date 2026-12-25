import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { NavigationContext } from "expo-router/react-navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AccessibilityInfo, BackHandler, Platform, Share } from "react-native";
import type { HouseView } from "@repo/house-scene/view";

const said = vi.hoisted(() => ({ toast: vi.fn() }));
const state = vi.hoisted(() => ({
  status: "authenticated" as string,
  testLab: false,
  me: {} as Record<string, unknown>,
  active: null as string | null,
  link: null as { token: string } | null,
  councils: [] as unknown[],
  decide: vi.fn<(answer: unknown) => Promise<unknown>>(),
  house: null as unknown,
  chapters: { data: [] } as Record<string, unknown>,
  funnel: vi.fn(),
  updateUser: vi.fn(),
  onboard: vi.fn<(body: unknown) => Promise<unknown>>(),
  sendPhoto: vi.fn(async () => undefined),
  pickLogo: vi.fn<() => Promise<unknown>>(),
  setLogo: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentUser: () => ({ data: state.me, isError: false }),
  useUpdateUser: () => ({ mutateAsync: state.updateUser }),
}));
vi.mock("@repo/hooks/use-nickname", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOwnNickname: () => ({ data: undefined }),
  useSetOwnNickname: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({ data: undefined }),
  useOnboardChapter: () => ({ mutateAsync: state.onboard }),
  useListChapters: () => state.chapters,
  accessibleChaptersQuery: () => ({
    queryKey: ["chapters"],
    queryFn: async () => [],
  }),
  useRequestChapterLogoUploadUrl: () => ({ mutateAsync: vi.fn() }),
  useConfirmChapterLogo: () => ({ mutateAsync: vi.fn() }),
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
  useStartFunnel: (options: unknown) => {
    state.funnel(options);
    return () => true;
  },
}));
// The drawing says nothing; what it was asked to show is kept.
vi.mock("../../house/house", () => ({
  useHouse: (view: unknown) => {
    state.house = view;
    return { arrived: true, hurry: () => undefined };
  },
}));
vi.mock("../held-photo", () => ({
  useHeldPhoto: () => ({
    picking: false,
    print: null,
    picked: false,
    pick: vi.fn(),
    send: state.sendPhoto,
  }),
}));
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ status: state.status }),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: false }),
}));
vi.mock("@/lib/test-lab", () => ({ isFirebaseTestLab: () => state.testLab }));
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => async (id: string) => {
    state.active = id;
    return true;
  },
}));
vi.mock("@/lib/onboarding/chapter-wizard/chapter-logo", () => ({
  pickChapterLogo: () => state.pickLogo(),
  setPickedChapterLogo: () => state.setLogo(),
}));

import {
  choiceFromDirectoryRow,
  holdFoundingChoice,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { COUNCIL_INVITE_WORDS, START_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { channelPath, HOME_PATH } from "../../shell/places";
import { landingThenPath } from "../../shell/land-in-app";
import { timing } from "@repo/theme/phone";
import { FrappUi } from "../../ui/provider";
import { FoundFlow } from "./found-flow";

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
const LOGO = {
  status: "picked",
  image: {
    uri: "file:///logo.png",
    filename: "logo.png",
    contentType: "image/png",
    byteSize: 10,
  },
};
const GENERAL = landingThenPath(channelPath("c-gen"));

/**
 * The phone's screens for starting a chapter. Which step comes when, what is
 * asked of the API and how each failure goes is `use-found-flow.spec.ts`'s:
 * here is that each is drawn and wired, and what only a phone has: its logo
 * picker, its share sheet, its back button and its swipe.
 */
describe("starting a chapter on the phone", () => {
  const router = vi.mocked(useRouter)();
  const os = Platform.OS;
  const navigation = {
    setOptions: vi.fn(),
    getParent: () => undefined,
    isFocused: () => true,
    addListener: () => () => undefined,
  };
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);
  const words = () => screenText(tree!);
  const house = () => state.house as HouseView;

  const wait = (ms = 0) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  async function draw(choice: FoundingChoice | null = PICKED) {
    holdFoundingChoice(choice);
    await act(async () => {
      tree = create(
        <NavigationContext.Provider value={navigation as never}>
          <QueryClientProvider client={new QueryClient()}>
            <FrappUi>
              <FoundFlow />
            </FrappUi>
          </QueryClientProvider>
        </NavigationContext.Provider>,
      );
    });
  }
  const sentTo = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Redirect")[0]
      ?.props.href;
  /** As far as the chapter being made. */
  async function setUp() {
    await draw();
    await wait(timing.chapterHangs);
    await press(START_WORDS.continue);
    await press(START_WORDS.setUpNamed(KTG));
  }
  async function ready() {
    await setUp();
    for (let beat = 0; beat < 5; beat += 1) await wait(timing.setUpBeat);
    expect(words()).toContain(START_WORDS.isReady(KTG));
  }
  /** Android's back: the newest listener still subscribed answers it. */
  async function pressBack() {
    const { calls, results } = vi.mocked(BackHandler.addEventListener).mock;
    const at = calls.findLastIndex(
      (_, index) =>
        vi.mocked(results[index]!.value.remove).mock.calls.length === 0,
    );
    let answered: boolean | null | undefined = false;
    await act(async () => {
      answered = calls[at]?.[1]({} as never);
    });
    return answered;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    state.status = "authenticated";
    state.testLab = false;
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
    state.pickLogo.mockResolvedValue({ status: "cancelled" });
    state.setLogo.mockResolvedValue({ status: "updated" });
    vi.mocked(router.canGoBack).mockReturnValue(false);
    vi.mocked(useLocalSearchParams).mockReturnValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    Platform.OS = os;
    vi.useRealTimers();
    holdFoundingChoice(null);
  });

  describe("with nothing to start", () => {
    it("is Find's to ask, with the chapter the link names", async () => {
      await draw(null);
      expect(sentTo()).toBe("/join");
      act(() => tree!.unmount());
      vi.mocked(useLocalSearchParams).mockReturnValue({
        chapter: "Kappa Tau & Gamma",
      });
      await draw(null);
      expect(sentTo()).toBe("/join?chapter=Kappa%20Tau%20%26%20Gamma");
      act(() => tree!.unmount());
      state.status = "unauthenticated";
      await draw(null);
      expect(sentTo()).toBe("/join?chapter=Kappa%20Tau%20%26%20Gamma");
    });

    it("is the app's for someone who has a chapter, as after starting one", async () => {
      const opening = async () => {
        await draw(null);
        expect(sentTo()).toBeUndefined();
        expect(house()).toMatchObject({ place: "room", name: "" });
        expect(find(/./, "onPress")).toEqual([]);
        act(() => tree!.unmount());
      };
      // Opened cold, before it is known who is here.
      state.status = "hydrating";
      await opening();
      state.status = "authenticated";
      state.chapters = { data: undefined, isPending: true, isFetching: true };
      await opening();
      state.chapters = { data: [{ id: "ch-ktg" }], isPending: false };
      await draw(null);
      expect(sentTo()).toBe(HOME_PATH);
    });

    it("asks who is there first", async () => {
      state.status = "unauthenticated";
      await draw();
      expect(sentTo()).toBe("/sign-in");
    });
  });

  it("starts a chapter, from its color to its general", async () => {
    await draw();
    expect(house()).toMatchObject({ name: KTG, school: "" });
    await wait(timing.chapterHangs);
    expect(words()).toContain(START_WORDS.colorTitle);
    expect(house()).toMatchObject({ school: "Cyprus-Rhodes" });

    const dots = find(/./, "onPress").filter(
      ({ props }) => props.accessibilityRole === "radio",
    );
    expect(dots.map(({ props }) => props.accessibilityState.checked)).toEqual([
      true,
      ...Array.from({ length: 7 }, () => false),
    ]);
    await act(async () => dots[2]!.props.onPress());
    expect(house().accent).not.toBe(PICKED.identity.colorAccent);

    await press(START_WORDS.continue);
    expect(words()).toContain("Casey Cartwright");
    expect(words()).toContain(START_WORDS.terms.lead.trim());
    expect(house().you).toMatchObject({ initials: "CC", waiting: false });

    await press(START_WORDS.setUpNamed(KTG));
    await wait();
    expect(words()).toContain(START_WORDS.settingUp(KTG));
    expect(words()).toContain("Casey Cartwright, President");
    expect(
      tree!.root.findAll(
        ({ type, props }) =>
          typeof type === "string" &&
          /, (Setting up|Done)$/.test(props.accessibilityLabel),
      ).length,
    ).toBe(3);

    for (let beat = 0; beat < 5; beat += 1) await wait(timing.setUpBeat);
    // Each is heard as it is done, on an iPhone too.
    expect(
      AccessibilityInfo.announceForAccessibilityWithOptions,
    ).toHaveBeenCalledWith(
      `Casey Cartwright, President, ${START_WORDS.rowState.done}`,
      { queue: true },
    );
    expect(words()).toContain(START_WORDS.isReady(KTG));
    expect(house()).toMatchObject({ frames: true, light: 1 });
    expect(state.sendPhoto).toHaveBeenCalledOnce();
    await press(START_WORDS.later);
    expect(router.replace).toHaveBeenCalledExactlyOnceWith(GENERAL);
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
      expect(words()).toContain(COUNCIL_INVITE_WORDS.title(IFC));
      expect(words()).toContain(COUNCIL_INVITE_WORDS.sees(true));
    }

    it("is joined with one press, and its flag goes up", async () => {
      await asked();
      expect(house().council).toBeNull();
      await press(COUNCIL_INVITE_WORDS.join);
      expect(state.decide).toHaveBeenCalledExactlyOnceWith({
        linkId: "link-1",
        status: "accepted",
      });
      expect(words()).toContain(START_WORDS.isReady(KTG));
      expect(house().council).toBe(IFC);
    });

    it("is left for later by Not now", async () => {
      await asked();
      await press(COUNCIL_INVITE_WORDS.later);
      expect(words()).toContain(START_WORDS.isReady(KTG));
      expect(state.decide).not.toHaveBeenCalled();
      expect(house().council).toBeNull();
    });

    it("is left for later by Android's back", async () => {
      Platform.OS = "android";
      await asked();
      expect(await pressBack()).toBe(true);
      expect(words()).toContain(START_WORDS.isReady(KTG));
      expect(state.decide).not.toHaveBeenCalled();
      expect(router.replace).not.toHaveBeenCalled();
    });
  });

  describe("its logo", () => {
    it("stays on the phone until there is a chapter to send it to", async () => {
      state.pickLogo.mockResolvedValue(LOGO);
      await draw();
      await wait(timing.chapterHangs);
      await press(START_WORDS.addLogo);
      expect(find(START_WORDS.changeLogo)).toHaveLength(1);
      expect(state.setLogo).not.toHaveBeenCalled();
      await press(START_WORDS.continue);
      await press(START_WORDS.setUpNamed(KTG));
      await wait();
      expect(state.setLogo).toHaveBeenCalledOnce();
      expect(said.toast).not.toHaveBeenCalled();
    });

    it("says why one can't be used, and why one didn't go up, holding nothing back", async () => {
      state.pickLogo.mockResolvedValueOnce({
        status: "refused",
        reason: "Logos can be JPEG, PNG, GIF or WebP.",
      });
      await draw();
      await wait(timing.chapterHangs);
      await press(START_WORDS.addLogo);
      expect(said.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          line: "Logos can be JPEG, PNG, GIF or WebP.",
          track: "found-flow: logo refused",
        }),
      );
      expect(find(START_WORDS.addLogo)).toHaveLength(1);

      state.pickLogo.mockResolvedValue(LOGO);
      state.setLogo.mockResolvedValue({ status: "refused", reason: "Busy." });
      await press(START_WORDS.addLogo);
      await press(START_WORDS.continue);
      await press(START_WORDS.setUpNamed(KTG));
      for (let beat = 0; beat < 5; beat += 1) await wait(timing.setUpBeat);
      expect(said.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          line: START_WORDS.logoFailed,
          track: "found-flow: logo failed",
        }),
      );
      expect(words()).toContain(START_WORDS.isReady(KTG));
    });
  });

  describe("going back", () => {
    it("goes to the Find it was opened from, or to a Find of its own", async () => {
      vi.mocked(router.canGoBack).mockReturnValue(true);
      await draw();
      await wait(timing.chapterHangs);
      await press(START_WORDS.back);
      expect(router.back).toHaveBeenCalledOnce();
      expect(router.replace).not.toHaveBeenCalled();
      vi.mocked(router.canGoBack).mockReturnValue(false);
      await press(START_WORDS.back);
      expect(router.replace).toHaveBeenCalledExactlyOnceWith("/join");
    });

    it("is held while the chapter is being made, and goes into it after", async () => {
      Platform.OS = "android";
      state.onboard.mockReturnValueOnce(new Promise(() => undefined));
      await setUp();
      await wait(timing.setUpBeat);
      expect(find(START_WORDS.back)).toEqual([]);
      expect(await pressBack()).toBe(true);
      expect(words()).toContain(START_WORDS.settingUp(KTG));
      expect(router.replace).not.toHaveBeenCalled();
      act(() => tree!.unmount());

      await ready();
      expect(await pressBack()).toBe(true);
      expect(router.replace).toHaveBeenCalledExactlyOnceWith(GENERAL);
    });

    it("never by an iPhone's swipe, which would leave the whole flow", async () => {
      await draw();
      expect(navigation.setOptions).toHaveBeenLastCalledWith({
        gestureEnabled: false,
      });
      act(() => tree!.unmount());
      expect(navigation.setOptions).toHaveBeenLastCalledWith({
        gestureEnabled: true,
      });
      tree = undefined;
    });
  });

  describe("inviting the members", () => {
    async function share() {
      await ready();
      await press(START_WORDS.inviteMembers);
      expect(words()).toContain(START_WORDS.invited("Casey", KTG));
    }

    it("opens the phone's share sheet with the message and the link, and stays when it is closed", async () => {
      await share();
      vi.mocked(Share.share).mockResolvedValueOnce({
        action: Share.dismissedAction,
      });
      await press(START_WORDS.shareLink);
      expect(Share.share).toHaveBeenLastCalledWith({
        message: expect.stringMatching(
          /^Kappa Tau Gamma is on Frapp now.* https:\/\/\S+\/join\?token=tok-1$/,
        ),
      });
      expect(router.replace).not.toHaveBeenCalled();
      vi.mocked(Share.share).mockResolvedValueOnce({
        action: Share.sharedAction,
      });
      await press(START_WORDS.shareLink);
      expect(router.replace).toHaveBeenCalledExactlyOnceWith(GENERAL);
    });

    it("says Copied where Copy link was, then goes in", async () => {
      await share();
      await press(START_WORDS.copyLink);
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
        expect.stringMatching(/\/join\?token=tok-1$/),
      );
      expect(find(START_WORDS.copied)).toHaveLength(1);
      expect(router.replace).not.toHaveBeenCalled();
      await wait(timing.copiedThenIn);
      expect(router.replace).toHaveBeenCalledExactlyOnceWith(GENERAL);
    });

    it("says there where the clipboard refuses, and stays", async () => {
      vi.mocked(Clipboard.setStringAsync).mockResolvedValueOnce(false);
      await share();
      await press(START_WORDS.copyLink);
      await wait(timing.copiedThenIn);
      expect(find("Couldn't copy")).toHaveLength(1);
      expect(router.replace).not.toHaveBeenCalled();
    });

    it("holds both until there is a link, saying why", async () => {
      state.link = null;
      await setUp();
      await wait(timing.setUpLongest);
      for (let beat = 0; beat < 5; beat += 1) await wait(timing.setUpBeat);
      await press(START_WORDS.inviteMembers);
      await press(START_WORDS.shareLink);
      expect(Share.share).not.toHaveBeenCalled();
      expect(words()).toContain(START_WORDS.linkNotReady);
      expect(
        find(START_WORDS.copyLink)[0]!.props.accessibilityState.disabled,
      ).toBe(true);
    });
  });

  it("records nothing from a phone in a test lab", async () => {
    await draw();
    expect(state.funnel).toHaveBeenLastCalledWith({
      app: "mobile",
      enabled: true,
    });
    state.testLab = true;
    act(() => tree!.unmount());
    await draw();
    expect(state.funnel).toHaveBeenLastCalledWith({
      app: "mobile",
      enabled: false,
    });
  });
});
