import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import { BackHandler, Share } from "react-native";
import { NavigationContext } from "expo-router/react-navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({
  active: null as string | null,
  status: "authenticated",
  testLab: false,
  onboard: vi.fn<(body: unknown) => Promise<unknown>>(async () => ({
    id: "ch-north",
  })),
  select: vi.fn<(id: string) => Promise<boolean>>(async () => true),
  house: undefined as unknown,
  channels: [] as unknown[],
  link: {
    token: "tok-marcus" as string | null,
    state: "ready" as "ready" | "waiting" | "failed",
  },
  linkThrows: false,
  linkAsked: vi.fn(),
  houseLive: vi.fn(),
  pickLogo: vi.fn(async (): Promise<unknown> => ({ status: "cancelled" })),
  setLogo: vi.fn(async (): Promise<unknown> => ({ status: "updated" })),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useCurrentUser: () => ({
      data: { display_name: "Marcus Hale" },
      isPending: false,
    }),
    useOnboardChapter: () => ({ mutateAsync: state.onboard }),
    useActiveChapterId: () => state.active,
    useHouse: (options?: { enabled?: boolean }) => ({
      data: options?.enabled === false ? undefined : state.house,
    }),
    useChannels: (options?: { enabled?: boolean }) =>
      options?.enabled === false
        ? { data: undefined, isSuccess: false, isError: false }
        : { data: state.channels, isSuccess: true, isError: false },
    useRequestChapterLogoUploadUrl: () => ({ mutateAsync: vi.fn() }),
    useConfirmChapterLogo: () => ({ mutateAsync: vi.fn() }),
    useFounderChapterLink: (enabled: boolean) => {
      state.linkAsked(enabled);
      return enabled ? state.link : { token: null, state: "waiting" };
    },
  };
});
vi.mock("./use-house-live", () => ({
  useHouseLive: (chapterId: string | null, options?: { enabled?: boolean }) =>
    state.houseLive(chapterId, options),
}));
vi.mock("@/lib/onboarding/chapter-wizard/invite-link", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/onboarding/chapter-wizard/invite-link")
  >("@/lib/onboarding/chapter-wizard/invite-link");
  return {
    ...actual,
    // A build on a public http: origin, which `mintJoinUrl` refuses.
    webJoinUrl: (token: string) => {
      if (state.linkThrows) throw new Error("http: origin");
      return actual.webJoinUrl(token);
    },
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ status: state.status }),
}));
vi.mock("@/lib/test-lab", () => ({ isFirebaseTestLab: () => state.testLab }));
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => async (id: string) => {
    const ok = await state.select(id);
    if (ok) state.active = id;
    return ok;
  },
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseClient: () => null }));
vi.mock("@/lib/onboarding/chapter-wizard/chapter-logo", () => ({
  pickChapterLogo: () => state.pickLogo(),
  setPickedChapterLogo: () => state.setLogo(),
}));

import {
  choiceByHand,
  choiceFromDirectoryRow,
  foundingChapterName,
  heldFoundingChoice,
  holdFoundingChoice,
} from "@repo/hooks/founding";
import { FOUNDING_SETUP_PACE } from "@repo/hooks/founding-setup";
import * as Clipboard from "expo-clipboard";
import { FrappClientProvider } from "@repo/hooks";
import { fakeStartFunnel } from "@repo/hooks/test-start-funnel";
import { CONTROL_WORDS, FOUND_WORDS, JOIN_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../../ui/provider";
import { FoundFlow } from "./found-flow";

/**
 * The founder's path on the phone (Cutover 4.4, #6562), from the chapter
 * picked on Find your chapter (#8311), whose own spec is
 * `find/find-chapter.spec.tsx`. Chapters and people are made up: Northfield
 * at State University, founded by Marcus Hale.
 */
const NORTHFIELD = {
  id: "dir-north",
  org_letters: "ΦΓΔ",
  org_name: "Phi Gamma Delta",
  archetype: "ifc",
  chapter_designation: "Northfield",
  university: "State University",
  university_short: "SU",
  founded_year: 1920,
  default_colors: null,
  website: null,
  on_frapp: false,
};
const JUST_NOW = new Date(Date.now() + 60_000).toISOString();
function newHouse(withChris = false) {
  return {
    classes: [{ id: "class-fall", name: "Fall 2024" }],
    members: [
      {
        id: "m-marcus",
        user_id: "u-marcus",
        display_name: "Marcus Hale",
        avatar_url: null,
        pledge_class_id: null,
        joined_at: new Date(Date.now() - 60_000).toISOString(),
      },
      ...(withChris
        ? [
            {
              id: "m-chris",
              user_id: "u-chris",
              display_name: "Chris Okafor",
              avatar_url: null,
              pledge_class_id: "class-fall",
              joined_at: JUST_NOW,
            },
          ]
        : []),
    ],
    invited_pending: 0,
    viewer_member_id: "m-marcus",
  };
}

describe("the phone's founder's path", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    vi.clearAllMocks();
    // The chapter being set up draws its rows, and leaves, on a clock.
    vi.useFakeTimers();
    state.active = null;
    state.status = "authenticated";
    state.testLab = false;
    state.house = undefined;
    state.channels = [];
    state.link = { token: "tok-marcus", state: "ready" };
    state.linkThrows = false;
    vi.mocked(router.canGoBack).mockReturnValue(false);
    state.onboard.mockImplementation(async () => ({ id: "ch-north" }));
    state.select.mockImplementation(async () => true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
    // The choice is the session's (`holdFoundingChoice`): none for the next.
    holdFoundingChoice(null);
  });

  // The flow's screen on the stack, for the iOS swipe it holds.
  const navigation = {
    setOptions: vi.fn(),
    getParent: () => undefined,
    // The skeleton holds the screen's content while it shows (#7604).
    isFocused: () => true,
    addListener: () => () => undefined,
  };
  /** The drawn flow's query cache. */
  let client: QueryClient;
  function draw(flow = <FoundFlow />) {
    client = new QueryClient();
    act(() => {
      tree = create(
        <NavigationContext.Provider value={navigation as never}>
          <QueryClientProvider client={client}>
            <FrappUi>{flow}</FrappUi>
          </QueryClientProvider>
        </NavigationContext.Provider>,
      );
    });
    return screenText(tree!);
  }
  /** Android's back: the newest listener still subscribed answers it. */
  async function pressBack() {
    const added = vi.mocked(BackHandler.addEventListener).mock;
    const live = added.calls
      .map(([event, handler], index) => ({ event, handler, index }))
      .filter(
        ({ event, index }) =>
          event === "hardwareBackPress" &&
          vi.mocked(added.results[index]!.value.remove).mock.calls.length === 0,
      );
    const newest = live[live.length - 1];
    if (!newest) throw new Error("Nothing answers back");
    await act(async () => {
      (newest.handler as () => boolean)();
    });
  }
  /** Whether the swipe is held right now, by the last word on it. */
  const swipeHeld = () =>
    navigation.setOptions.mock.calls.at(-1)?.[0]?.gestureEnabled === false;
  /** The chapter the house's mark draws, wherever a house is on screen. */
  const markNames = () =>
    tree!.root
      .findAll(
        (node) =>
          typeof node.type !== "string" &&
          typeof node.props.chapter?.name === "string",
      )
      .map((node) => node.props.chapter.name as string);
  /** The last word `useHouseLive` got, on the last render. */
  const houseLiveNow = () => state.houseLive.mock.calls.at(-1);
  const words = () => screenText(tree!);
  /** The colour step, as Find your chapter's Start on Northfield leaves it. */
  async function toColour() {
    holdFoundingChoice(choiceFromDirectoryRow(NORTHFIELD as never, null));
    draw();
  }
  const wait = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  /** One more row of the chapter being set up. */
  const nextRow = () => wait(FOUNDING_SETUP_PACE.between);
  /** The setup screen's rows, as a screen reader hears them. */
  const setupRows = () =>
    tree!.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole !== "header" &&
          typeof node.props.accessibilityLabel === "string" &&
          Object.values(FOUND_WORDS.setupState).some((state) =>
            String(node.props.accessibilityLabel).endsWith(`, ${state}`),
          ),
      )
      .map((node) => String(node.props.accessibilityLabel));
  /**
   * Open <chapter>, then through the chapter being set up to the open
   * house: every row drawn, then the list held.
   */
  async function open(name = "Northfield") {
    await press.press(FOUND_WORDS.open(name));
    for (let row = 0; row < 6; row += 1) await nextRow();
    await wait(FOUNDING_SETUP_PACE.hold);
  }
  /** What `toast` was last asked to say. */
  const toasted = () => said.toast.mock.calls.map(([message]) => message);

  it("opened with no chapter picked, goes to Find your chapter and draws nothing", () => {
    draw();
    expect(router.replace).toHaveBeenCalledWith("/join");
    expect(tree!.root.findByType(FoundFlow).children).toHaveLength(0);
    expect(words()).toBe("");
    expect(state.onboard).not.toHaveBeenCalled();
  });

  it("starts at the colour step of the chapter picked on Find, with no search of its own", async () => {
    await toColour();
    expect(words()).toContain(FOUND_WORDS.eyebrow);
    expect(words()).toContain(FOUND_WORDS.colourTitle("Northfield"));
    expect(router.replace).not.toHaveBeenCalled();
    expect(
      tree!.root.findAll(
        (node) => typeof node.props.onChangeText === "function",
      ),
    ).toHaveLength(0);
    // Still held: leaving and coming back finds the same chapter.
    expect(heldFoundingChoice()?.directoryId).toBe("dir-north");
  });

  it("opens a chapter added by hand, with no directory row", async () => {
    const choice = choiceByHand({
      org: "Ridge Club",
      chapter: "",
      school: "Ridge State",
      archetype: "service",
    });
    const name = foundingChapterName(choice.identity);
    holdFoundingChoice(choice);
    draw();
    expect(words()).toContain(FOUND_WORDS.colourTitle(name));
    state.house = newHouse();
    await open(name);
    const body = state.onboard.mock.calls[0]![0] as Record<string, unknown>;
    expect(body).toMatchObject({
      name: "Ridge Club",
      university: "Ridge State",
      org_archetype: "service",
      accept_terms_privacy: true,
    });
    expect(body).not.toHaveProperty("directory_id");
    expect(words()).toContain(FOUND_WORDS.openTitle(name));
  });

  it("picks a row's colour step, and Open makes, activates and opens the chapter", async () => {
    await toColour();
    expect(words()).toContain(FOUND_WORDS.colourTitle("Northfield"));
    expect(words()).toContain(JOIN_WORDS.terms.lead.trim());
    // Tapping a colour repaints the mark at once.
    const [swatch] = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "radio" &&
        typeof node.props.onPress === "function" &&
        node.props.accessibilityState?.checked === false,
    );
    const hex = String(swatch!.props.accessibilityLabel);
    const painted = (fill: string) =>
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          [node.props.style]
            .flat(Infinity)
            .some(
              (style) =>
                (
                  style as { backgroundColor?: string } | null
                )?.backgroundColor?.toLowerCase() === fill.toLowerCase(),
            ),
      ).length;
    const swatchFill = (
      swatch!.findAll(
        (node) =>
          typeof node.type === "string" &&
          [node.props.style].flat(Infinity).some((style) => {
            const fill = (style as { backgroundColor?: string } | null)
              ?.backgroundColor;
            return typeof fill === "string" && fill.startsWith("#");
          }),
      )[0]!.props.style as unknown[]
    )
      .flat(Infinity)
      .map(
        (style) =>
          (style as { backgroundColor?: string } | null)?.backgroundColor,
      )
      .find((fill) => typeof fill === "string") as string;
    expect(hex.length).toBeGreaterThan(0);
    const before = painted(swatchFill);
    await act(async () => swatch!.props.onPress());
    // The house's mark takes the colour too.
    expect(painted(swatchFill)).toBeGreaterThan(before);
    state.house = newHouse();
    state.channels = [
      {
        id: "c-ann",
        name: "Announcements",
        type: "PUBLIC",
        is_read_only: true,
      },
      { id: "c-bro", name: "Brothers", type: "PUBLIC" },
      { id: "c-in", name: "In house", type: "PUBLIC" },
      { id: "c-4", name: "Rush", type: "PUBLIC" },
      { id: "c-dm", name: "dm", type: "DM" },
    ];
    await open();
    const body = state.onboard.mock.calls[0]![0] as Record<string, unknown>;
    expect(body).toMatchObject({
      name: "Phi Gamma Delta",
      university: "State University",
      directory_id: "dir-north",
      accept_terms_privacy: true,
    });
    expect(state.select).toHaveBeenCalledWith("ch-north");
    expect(words()).toContain(FOUND_WORDS.openTitle("Northfield"));
    expect(words()).toContain(FOUND_WORDS.openLine(null));
    expect(words()).toContain(
      JOIN_WORDS.eyebrow("Northfield", "State University"),
    );
    expect(words()).toContain("Announcements");
    expect(words()).toContain(FOUND_WORDS.moreChannels(1));
    expect(words()).not.toContain("dm");
  });

  it("sends the logo picked on the colour step once the chapter is open", async () => {
    state.pickLogo.mockResolvedValueOnce({
      status: "picked",
      image: {
        uri: "file:///logo.png",
        filename: "logo.png",
        contentType: "image/png",
        byteSize: 10,
      },
    });
    await toColour();
    await press.press(FOUND_WORDS.addLogo);
    expect(words()).not.toContain(FOUND_WORDS.addLogo);
    expect(state.setLogo).not.toHaveBeenCalled();
    await open();
    expect(state.setLogo).toHaveBeenCalledTimes(1);
  });

  it("holds the choice until the chapter is made, then clears it for the next visit to Find", async () => {
    await toColour();
    expect(heldFoundingChoice()).not.toBeNull();
    state.house = newHouse();
    await open();
    expect(words()).toContain(FOUND_WORDS.openTitle("Northfield"));
    expect(heldFoundingChoice()).toBeNull();
  });

  it("sends a row someone founded meanwhile back to Find, saying so, its choice cleared", async () => {
    state.onboard.mockRejectedValueOnce({
      statusCode: 409,
      code: "chapter.already_on_frapp",
      message: "Already on Frapp",
    });
    await toColour();
    await open();
    expect(heldFoundingChoice()).toBeNull();
    expect(toasted()).toEqual([
      expect.objectContaining({
        tone: "error",
        line: FOUND_WORDS.alreadyOnFrapp,
        track: "found-flow: already on Frapp",
      }),
    ]);
    // Nothing behind a link straight here: Find is `/join`.
    expect(router.replace).toHaveBeenCalledWith("/join");
    expect(router.back).not.toHaveBeenCalled();
    expect(state.select).not.toHaveBeenCalled();
    expect(words()).not.toContain(FOUND_WORDS.openTitle("Northfield"));
  });

  it("lets go of the choice once the chapter is made, even when it can't be made the active one", async () => {
    state.select.mockImplementation(async () => false);
    await toColour();
    await open();
    expect(state.onboard).toHaveBeenCalledTimes(1);
    expect(heldFoundingChoice()).toBeNull();
  });

  it("goes back to the Find it was pushed from when a row was founded meanwhile", async () => {
    vi.mocked(router.canGoBack).mockReturnValue(true);
    state.onboard.mockRejectedValueOnce({
      statusCode: 409,
      code: "chapter.already_on_frapp",
      message: "Already on Frapp",
    });
    await toColour();
    await open();
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("says another failure on the colour step, and keeps the choice to try again", async () => {
    state.onboard.mockRejectedValueOnce(new Error("offline"));
    await toColour();
    await open();
    expect(words()).toContain(FOUND_WORDS.colourTitle("Northfield"));
    expect(heldFoundingChoice()?.directoryId).toBe("dir-north");
    expect(toasted()).toEqual([
      expect.objectContaining({ tone: "error", line: expect.any(String) }),
    ]);
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.back).not.toHaveBeenCalled();
    // The second press opens it.
    state.house = newHouse();
    await open();
    expect(words()).toContain(FOUND_WORDS.openTitle("Northfield"));
  });

  it("Later goes into the chapter's Announcements, the flow ended", async () => {
    await toColour();
    state.house = newHouse();
    state.channels = [
      {
        id: "c-ann",
        name: "Announcements",
        type: "PUBLIC",
        is_read_only: true,
      },
    ];
    await open();
    await press.press(FOUND_WORDS.later);
    expect(router.replace).toHaveBeenCalledWith(
      expect.stringContaining(encodeURIComponent("channel=c-ann")),
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it("draws the mark's chapter as chapters.name will name it, on every step", async () => {
    await toColour();
    // The heading is the chapter's; the mark is the organization's name.
    expect(words()).toContain(FOUND_WORDS.colourTitle("Northfield"));
    expect(markNames()).toEqual(["Phi Gamma Delta"]);
    state.house = newHouse();
    await open();
    expect(markNames()).toEqual(["Phi Gamma Delta"]);
    await press.press(FOUND_WORDS.bringThemIn);
    expect(new Set(markNames())).toEqual(new Set(["Phi Gamma Delta"]));
    await press.press(FOUND_WORDS.share);
    expect(markNames()).toEqual(["Phi Gamma Delta"]);
  });

  it("previews the link's own house, a window waiting for whoever opens it", async () => {
    await toColour();
    state.house = newHouse();
    await open();
    await press.press(FOUND_WORDS.bringThemIn);
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel ===
          "The chapter's house: 1 of 2 are home",
      ),
    ).not.toHaveLength(0);
  });

  it("watches the house on the share sheet and while they move in, not before", async () => {
    await toColour();
    state.house = newHouse();
    await open();
    expect(houseLiveNow()).toEqual(["ch-north", { enabled: false }]);
    await press.press(FOUND_WORDS.bringThemIn);
    expect(houseLiveNow()).toEqual(["ch-north", { enabled: true }]);
    await press.press(FOUND_WORDS.share);
    expect(words()).toContain(FOUND_WORDS.movingTitle);
    expect(houseLiveNow()).toEqual(["ch-north", { enabled: true }]);
  });

  it("counts a copied link as shared: closing the sheet then watches them move in", async () => {
    await toColour();
    state.house = newHouse();
    await open();
    await press.press(FOUND_WORDS.bringThemIn);
    await press.press(FOUND_WORDS.copy);
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
      expect.stringContaining("/join?token="),
    );
    expect(words()).toContain("Copied");
    expect(words()).not.toContain(FOUND_WORDS.movingTitle);
    await press.press(CONTROL_WORDS.close);
    expect(words()).toContain(FOUND_WORDS.movingTitle);
  });

  it("doesn't count a refused copy as shared, and says so on the button (#8554)", async () => {
    vi.mocked(Clipboard.setStringAsync).mockResolvedValueOnce(false);
    await toColour();
    state.house = newHouse();
    await open();
    await press.press(FOUND_WORDS.bringThemIn);
    await press.press(FOUND_WORDS.copy);
    expect(words()).toContain("Couldn't copy");
    await press.press(CONTROL_WORDS.close);
    expect(words()).not.toContain(FOUND_WORDS.movingTitle);
  });

  it("closes an unshared sheet back to the open house", async () => {
    await toColour();
    state.house = newHouse();
    await open();
    await press.press(FOUND_WORDS.bringThemIn);
    await press.press(CONTROL_WORDS.close);
    expect(words()).toContain(FOUND_WORDS.bringThemIn);
    expect(words()).not.toContain(FOUND_WORDS.movingTitle);
  });

  it("says the link failed when the build's origin can't carry one, never throwing", async () => {
    state.linkThrows = true;
    await toColour();
    state.house = newHouse();
    await open();
    await press.press(FOUND_WORDS.bringThemIn);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error", line: FOUND_WORDS.linkFailed }),
    );
    await press.press(FOUND_WORDS.share);
    expect(Share.share).not.toHaveBeenCalled();
  });

  it("Back from the colour step leaves for the Find it was pushed from", async () => {
    vi.mocked(router.canGoBack).mockReturnValue(true);
    await toColour();
    await press.press(FOUND_WORDS.back);
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
    // Find still holds the search, and the choice, to come back with.
    expect(heldFoundingChoice()?.directoryId).toBe("dir-north");
  });

  it("Back from the colour step goes to /join when nothing is behind it", async () => {
    await toColour();
    await press.press(FOUND_WORDS.back);
    expect(router.replace).toHaveBeenCalledWith("/join");
    expect(router.back).not.toHaveBeenCalled();
  });

  it("leaves Android's back and the swipe to the navigator on the colour step", async () => {
    await toColour();
    // Neither is held: both pop this page, which is the way back to Find.
    expect(swipeHeld()).toBe(false);
    await expect(pressBack()).rejects.toThrow("Nothing answers back");
  });

  it("shows the chapter being set up while it is made: its name, its school, and the founder", async () => {
    let made: (value: unknown) => void = () => undefined;
    state.onboard.mockImplementationOnce(
      () => new Promise((resolve) => (made = resolve)),
    );
    await toColour();
    state.house = newHouse();
    await press.press(FOUND_WORDS.open("Northfield"));
    // The colour step is gone at the press: nothing here waits on a button.
    expect(words()).not.toContain(FOUND_WORDS.colourTitle("Northfield"));
    expect(words()).toContain("Northfield");
    expect(words()).toContain("State University");
    expect(setupRows()).toEqual([
      `Marcus Hale, ${FOUND_WORDS.founderTitle}, ${FOUND_WORDS.setupState.doing}`,
    ]);
    // Nothing to press, and no row arrives before the chapter exists.
    expect(
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          typeof node.props.onPress === "function",
      ),
    ).toHaveLength(0);
    await wait(FOUNDING_SETUP_PACE.longest * 2);
    expect(setupRows()).toHaveLength(1);
    expect(state.linkAsked).not.toHaveBeenCalledWith(true);
    await act(async () => made({ id: "ch-north" }));
    expect(setupRows()[0]).toContain(FOUND_WORDS.setupState.done);
  });

  it("draws what the chapter now has one row at a time, then opens the house", async () => {
    await toColour();
    state.house = newHouse();
    state.channels = [
      { id: "c-gen", name: "general", type: "PUBLIC" },
      {
        id: "c-ann",
        name: "announcements",
        type: "PUBLIC",
        is_read_only: true,
      },
      { id: "c-dm", name: "dm", type: "DM" },
    ];
    await press.press(FOUND_WORDS.open("Northfield"));
    const done = FOUND_WORDS.setupState.done;
    expect(setupRows()).toEqual([
      `Marcus Hale, ${FOUND_WORDS.founderTitle}, ${done}`,
    ]);
    await nextRow();
    expect(setupRows().at(-1)).toBe(`general, ${done}`);
    await nextRow();
    expect(setupRows().at(-1)).toBe(`announcements, ${done}`);
    await nextRow();
    expect(setupRows()).toEqual([
      `Marcus Hale, ${FOUND_WORDS.founderTitle}, ${done}`,
      `general, ${done}`,
      `announcements, ${done}`,
      `${FOUND_WORDS.inviteLink}, ${done}`,
    ]);
    // The finished list is held before the house takes over.
    await wait(FOUNDING_SETUP_PACE.hold - 1);
    expect(words()).not.toContain(FOUND_WORDS.openTitle("Northfield"));
    await wait(1);
    expect(words()).toContain(FOUND_WORDS.openTitle("Northfield"));
    expect(setupRows()).toHaveLength(0);
  });

  it("asks for the founder's link as soon as the chapter exists, so Bring them in opens with it", async () => {
    await toColour();
    state.house = newHouse();
    expect(state.linkAsked).not.toHaveBeenCalledWith(true);
    await press.press(FOUND_WORDS.open("Northfield"));
    expect(state.linkAsked).toHaveBeenLastCalledWith(true);
  });

  it("keeps a slow link's row turning, and stops waiting on it in the end", async () => {
    state.link = { token: null, state: "waiting" };
    await toColour();
    state.house = newHouse();
    await open();
    expect(setupRows().at(-1)).toBe(
      `${FOUND_WORDS.inviteLink}, ${FOUND_WORDS.setupState.doing}`,
    );
    expect(words()).not.toContain(FOUND_WORDS.openTitle("Northfield"));
    await wait(FOUNDING_SETUP_PACE.longest);
    expect(words()).toContain(FOUND_WORDS.openTitle("Northfield"));
  });

  it("marks a link that couldn't be made and goes on to the house", async () => {
    state.link = { token: null, state: "failed" };
    await toColour();
    state.house = newHouse();
    await press.press(FOUND_WORDS.open("Northfield"));
    await nextRow();
    expect(setupRows().at(-1)).toBe(
      `${FOUND_WORDS.inviteLink}, ${FOUND_WORDS.setupState.missed}`,
    );
    await wait(FOUNDING_SETUP_PACE.hold);
    expect(words()).toContain(FOUND_WORDS.openTitle("Northfield"));
  });

  it("holds every way back while the chapter is made and shown set up", async () => {
    let made: (value: unknown) => void = () => undefined;
    state.onboard.mockImplementationOnce(
      () => new Promise((resolve) => (made = resolve)),
    );
    vi.mocked(router.canGoBack).mockReturnValue(true);
    await toColour();
    state.house = newHouse();
    await press.press(FOUND_WORDS.open("Northfield"));
    expect(swipeHeld()).toBe(true);
    await pressBack();
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    // It exists a moment later: still held while its rows are drawn.
    await act(async () => made({ id: "ch-north" }));
    expect(swipeHeld()).toBe(true);
    await pressBack();
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    await nextRow();
    await wait(FOUNDING_SETUP_PACE.hold);
    expect(words()).toContain(FOUND_WORDS.openTitle("Northfield"));
  });

  it("once the chapter exists, back goes into the app at it, the flow ended", async () => {
    await toColour();
    state.house = newHouse();
    state.channels = [
      {
        id: "c-ann",
        name: "Announcements",
        type: "PUBLIC",
        is_read_only: true,
      },
    ];
    await open();
    expect(swipeHeld()).toBe(true);
    await pressBack();
    expect(router.replace).not.toHaveBeenCalledWith("/join");
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith(
      expect.stringContaining(encodeURIComponent("channel=c-ann")),
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it("with Bring them in up, back closes the sheet rather than leaving", async () => {
    await toColour();
    state.house = newHouse();
    await open();
    await press.press(FOUND_WORDS.bringThemIn);
    await pressBack();
    expect(router.replace).not.toHaveBeenCalled();
    expect(words()).toContain(FOUND_WORDS.bringThemIn);
  });

  it("shares the founder's link with the message, then watches them move in", async () => {
    await toColour();
    state.house = newHouse();
    state.channels = [
      {
        id: "c-ann",
        name: "Announcements",
        type: "PUBLIC",
        is_read_only: true,
      },
    ];
    await open();
    await press.press(FOUND_WORDS.bringThemIn);
    expect(words()).toContain(
      FOUND_WORDS.previewTitle("Marcus Hale", "Northfield"),
    );
    expect(words()).toContain(FOUND_WORDS.previewLine);
    await press.press(FOUND_WORDS.share);
    expect(Share.share).toHaveBeenCalledWith({
      message: expect.stringMatching(
        new RegExp(`^${FOUND_WORDS.message} https?://.+tok-marcus`),
      ),
    });
    expect(words()).toContain(FOUND_WORDS.movingTitle);
    expect(words()).toContain(FOUND_WORDS.waitingLine);
  });

  it("names who just moved in, and Open goes to Announcements", async () => {
    await toColour();
    state.house = newHouse();
    state.channels = [
      {
        id: "c-ann",
        name: "Announcements",
        type: "PUBLIC",
        is_read_only: true,
      },
    ];
    await open();
    await press.press(FOUND_WORDS.bringThemIn);
    state.house = newHouse(true);
    await press.press(FOUND_WORDS.share);
    expect(words()).toContain(FOUND_WORDS.movingLine(2));
    expect(words()).toContain(FOUND_WORDS.movedIn("Chris Okafor"));
    expect(words()).toContain(FOUND_WORDS.movedInClass("Fall 2024"));
    await press.press(FOUND_WORDS.openChapter("Northfield"));
    expect(router.replace).toHaveBeenCalledWith(
      expect.stringContaining(encodeURIComponent("channel=c-ann")),
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it("holds Share until the founder's link is there", async () => {
    state.link = { token: null, state: "waiting" };
    await toColour();
    state.house = newHouse();
    await open();
    await wait(FOUNDING_SETUP_PACE.longest);
    await press.press(FOUND_WORDS.bringThemIn);
    expect(words()).not.toContain(FOUND_WORDS.linkFailed);
    await press.press(FOUND_WORDS.share);
    expect(Share.share).not.toHaveBeenCalled();
  });

  describe("the start funnel (#8874)", () => {
    // The steps before this flow (the way in, the search, Add your chapter)
    // are Find your chapter's: `find/find-chapter.spec.tsx`.
    const KTG = {
      ...NORTHFIELD,
      org_letters: "ΚΤΓ",
      org_name: "Kappa Tau Gamma",
      chapter_designation: "Cyprus",
      university: "Cyprus-Rhodes University",
      university_short: "CRU",
    };
    const typed = /Kappa|Cyprus|Rhodes|CRU|rusty/i;
    const reached = (step: string) => [`start-${step}`, { outcome: "reached" }];
    const finished = (step: string) => [
      `start-${step}`,
      { outcome: "finished" },
    ];
    const failed = (step: string, reason: string) => [
      `start-${step}`,
      { outcome: "failed", reason },
    ];
    /** As Find your chapter leaves it: a listed chapter's Start. */
    const funnelled = () => {
      holdFoundingChoice(choiceFromDirectoryRow(KTG as never, null));
      const funnel = fakeStartFunnel();
      draw(
        <FrappClientProvider client={funnel.client}>
          <FoundFlow />
        </FrappClientProvider>,
      );
      return funnel;
    };
    const pressOpen = () => press.press(FOUND_WORDS.open("Cyprus"));

    it("follows the chapter picked on Find to an open one, and sends none of its words", async () => {
      const funnel = funnelled();
      await open("Cyprus");
      expect(words()).toContain(FOUND_WORDS.openTitle("Cyprus"));
      expect(funnel.events()).toEqual([
        reached("choose-look"),
        finished("choose-look"),
        reached("open-chapter"),
        finished("open-chapter"),
      ]);
      expect(funnel.sent()).not.toMatch(typed);
    });

    it("counts a retry as another attempt at opening, not a second look", async () => {
      state.onboard.mockRejectedValueOnce({ statusCode: 429 });
      const funnel = funnelled();
      await pressOpen();
      // Back on the colour step, which the chapter being set up had replaced.
      expect(words()).toContain(FOUND_WORDS.colourTitle("Cyprus"));
      await pressOpen();
      expect(funnel.events()).toEqual([
        reached("choose-look"),
        finished("choose-look"),
        reached("open-chapter"),
        failed("open-chapter", "rate_limited"),
        reached("open-chapter"),
        finished("open-chapter"),
      ]);
    });

    it("counts a row founded meanwhile, and leaves for Find without a second look", async () => {
      state.onboard.mockRejectedValueOnce({
        statusCode: 409,
        code: "chapter.already_on_frapp",
      });
      const funnel = funnelled();
      await pressOpen();
      expect(router.replace).toHaveBeenCalledWith("/join");
      expect(funnel.events()).toEqual([
        reached("choose-look"),
        finished("choose-look"),
        reached("open-chapter"),
        failed("open-chapter", "already_on_frapp"),
      ]);
    });

    it("counts a chapter made but not switched into as opened, and only that", async () => {
      state.select.mockImplementation(async () => false);
      const funnel = funnelled();
      await pressOpen();
      expect(funnel.events().slice(-2)).toEqual([
        reached("open-chapter"),
        finished("open-chapter"),
      ]);
    });

    it.each([
      ["signed out", () => (state.status = "unauthenticated")],
      ["from a Test Lab device", () => (state.testLab = true)],
    ])("sends nothing %s", async (_, set) => {
      set();
      const funnel = funnelled();
      await pressOpen();
      expect(state.onboard).toHaveBeenCalledTimes(1);
      expect(funnel.events()).toEqual([]);
    });
  });
});
