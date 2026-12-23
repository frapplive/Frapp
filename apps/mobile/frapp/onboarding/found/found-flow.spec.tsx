import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import { BackHandler, Share, StyleSheet } from "react-native";
import { NavigationContext } from "expo-router/react-navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({
  active: null as string | null,
  search: {
    data: [] as unknown[] | undefined,
    isPending: false,
    isError: false,
    isFetching: false,
    isPlaceholderData: false,
    error: null as unknown,
  },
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
  houseLive: vi.fn(),
  pickLogo: vi.fn(async (): Promise<unknown> => ({ status: "cancelled" })),
  setLogo: vi.fn(async (): Promise<unknown> => ({ status: "updated" })),
  searched: [] as string[],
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
    useDebouncedValue: <T,>(value: T) => value,
    useChapterDirectorySearch: (query: string) => {
      state.searched.push(query);
      return state.search;
    },
    useCurrentUser: () => ({
      data: { display_name: "Marcus Hale" },
      isPending: false,
    }),
    useOnboardChapter: () => ({ mutateAsync: state.onboard }),
    useActiveChapterId: () => state.active,
    useHouse: (options?: { enabled?: boolean }) => ({
      data: options?.enabled === false ? undefined : state.house,
    }),
    useChannels: () => ({ data: state.channels }),
    useRequestChapterLogoUploadUrl: () => ({ mutateAsync: vi.fn() }),
    useConfirmChapterLogo: () => ({ mutateAsync: vi.fn() }),
    useFounderChapterLink: () => state.link,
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

import * as Clipboard from "expo-clipboard";
import { FrappClientProvider } from "@repo/hooks";
import { fakeStartFunnel } from "@repo/hooks/test-start-funnel";
import { ARCHETYPES } from "@repo/org-archetypes";
import { CONTROL_WORDS, FOUND_WORDS, JOIN_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { opacity } from "../../theme";
import { FrappUi } from "../../ui/provider";
import { FoundFlow } from "./found-flow";

/**
 * The founder's path on the phone (Cutover 4.4, #6562). Chapters and people
 * are made up: Northfield at State University, founded by Marcus Hale.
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
const LAKEVIEW = {
  ...NORTHFIELD,
  id: "dir-lake",
  chapter_designation: "Lakeview",
  university: "Lakeview College",
  on_frapp: true,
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
    state.active = null;
    state.search = {
      data: [],
      isPending: false,
      isError: false,
      isFetching: false,
      isPlaceholderData: false,
      error: null,
    };
    state.status = "authenticated";
    state.testLab = false;
    state.house = undefined;
    state.channels = [];
    state.link = { token: "tok-marcus", state: "ready" };
    state.linkThrows = false;
    state.searched = [];
    state.onboard.mockImplementation(async () => ({ id: "ch-north" }));
    state.select.mockImplementation(async () => true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  // The flow's screen on the stack, for the iOS swipe it holds.
  const navigation = {
    setOptions: vi.fn(),
    getParent: () => undefined,
    // The skeleton holds the screen's content while it shows (#7604).
    isFocused: () => true,
    addListener: () => () => undefined,
  };
  function draw(flow = <FoundFlow />) {
    const client = new QueryClient();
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
  async function type(label: string, value: string) {
    const [field] = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onChangeText === "function",
    );
    if (!field) throw new Error(`No field named ${label}`);
    await act(async () => field.props.onChangeText(value));
  }
  async function toColour() {
    state.search.data = [NORTHFIELD, LAKEVIEW];
    draw();
    await type(FOUND_WORDS.findLabel, "North");
    await press.press(/Phi Gamma Delta · Northfield/);
  }

  it("opens on Find your chapter, Frapp speaking over the empty house", () => {
    const text = draw();
    expect(text).toContain(FOUND_WORDS.eyebrow);
    expect(text).toContain(FOUND_WORDS.findTitle);
    expect(text).toContain(FOUND_WORDS.notListed);
    expect(
      tree!.root.findAll((n) => n.props.testID === "house-empty"),
    ).not.toHaveLength(0);
  });

  it("lists the directory's rows with whether each is on Frapp", async () => {
    state.search.data = [NORTHFIELD, LAKEVIEW];
    draw();
    await type(FOUND_WORDS.findLabel, "North");
    expect(state.searched).toContain("North");
    expect(words()).toContain(FOUND_WORDS.rowLine("State University", false));
    expect(words()).toContain(FOUND_WORDS.rowLine("Lakeview College", true));
  });

  /** The results under the search, as drawn. */
  const results = () =>
    tree!.root.findAll((node) => node.props.testID === "found-results")[0]!;

  it("draws row-shaped bars before the first answer, never a line that grows into the list (#3436)", async () => {
    state.search = {
      ...state.search,
      data: undefined,
      isPending: true,
      isFetching: true,
    };
    draw();
    await type(FOUND_WORDS.findLabel, "North");
    const loading = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "progressbar" &&
        node.props.accessibilityLabel === FOUND_WORDS.searching,
    );
    expect(loading.length).toBeGreaterThan(0);
    expect(
      tree!.root.findAll((node) => node.props.testID === "found-results"),
    ).toHaveLength(0);
  });

  it("keeps the last answer on screen, dimmed, while the next one loads (#3436)", async () => {
    state.search = {
      ...state.search,
      data: [NORTHFIELD, LAKEVIEW],
      isFetching: true,
      isPlaceholderData: true,
    };
    draw();
    await type(FOUND_WORDS.findLabel, "North");
    expect(words()).toContain(FOUND_WORDS.rowLine("State University", false));
    expect(results().props.accessibilityState).toEqual({ busy: true });
    expect(StyleSheet.flatten(results().props.style)).toMatchObject({
      opacity: opacity.inFlight,
    });
    expect(words()).not.toContain(FOUND_WORDS.searching);

    // This query's answer in: the dim goes.
    state.search = {
      ...state.search,
      isFetching: false,
      isPlaceholderData: false,
    };
    await type(FOUND_WORDS.findLabel, "North ");
    expect(results().props.accessibilityState).toEqual({ busy: false });
    expect(StyleSheet.flatten(results().props.style)?.opacity).toBeUndefined();
  });

  it("states nothing found for a query only once it is answered, not from an earlier empty answer", async () => {
    state.search = {
      ...state.search,
      data: [],
      isFetching: true,
      isPlaceholderData: true,
    };
    draw();
    await type(FOUND_WORDS.findLabel, "Zeta");
    const nothing = () =>
      tree!.root.find((node) => node.props.testID === "found-nothing");
    expect(StyleSheet.flatten(nothing().props.style)).toMatchObject({
      opacity: 0,
    });
    expect(nothing().props.accessibilityElementsHidden).toBe(true);

    state.search = {
      ...state.search,
      isFetching: false,
      isPlaceholderData: false,
    };
    await type(FOUND_WORDS.findLabel, "Zeta ");
    expect(StyleSheet.flatten(nothing().props.style)?.opacity).toBeUndefined();
    expect(nothing().props.accessibilityElementsHidden).toBe(false);
    expect(words()).toContain(FOUND_WORDS.nothingFound("Zeta"));
  });

  it("leads a row already on Frapp to joining, never founding", async () => {
    state.search.data = [LAKEVIEW];
    draw();
    await type(FOUND_WORDS.findLabel, "Lake");
    await press.press(/Phi Gamma Delta · Lakeview/);
    expect(words()).toContain(
      FOUND_WORDS.onFrappTitle("Phi Gamma Delta · Lakeview"),
    );
    expect(words()).toContain(FOUND_WORDS.onFrappLine);
    expect(words()).not.toContain(FOUND_WORDS.colourTitle("Lakeview"));
    await press.press(FOUND_WORDS.pasteLink);
    expect(words()).not.toContain(FOUND_WORDS.pasteLink);
    await press.press(FOUND_WORDS.backToSearch);
    expect(words()).toContain(FOUND_WORDS.findTitle);
  });

  it("turns Not listed into the by-hand form, which asks for what it needs", async () => {
    draw();
    await press.press(FOUND_WORDS.notListed);
    expect(words()).toContain(FOUND_WORDS.byHandTitle);
    await press.press(FOUND_WORDS.next);
    expect(words()).not.toContain(FOUND_WORDS.colourTitle("Ridge"));
    await type(FOUND_WORDS.orgLabel, "Ridge Club");
    await type(FOUND_WORDS.schoolLabel, "Ridge State");
    // Still no kind of organization picked.
    await press.press(FOUND_WORDS.next);
    expect(words()).toContain(FOUND_WORDS.byHandTitle);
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
    await press.press(FOUND_WORDS.open("Northfield"));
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
    await press.press(FOUND_WORDS.open("Northfield"));
    expect(state.setLogo).toHaveBeenCalledTimes(1);
  });

  it("sends a row someone founded meanwhile back to Find, saying so", async () => {
    state.onboard.mockRejectedValueOnce({
      statusCode: 409,
      code: "chapter.already_on_frapp",
      message: "Already on Frapp",
    });
    await toColour();
    await press.press(FOUND_WORDS.open("Northfield"));
    expect(words()).toContain(FOUND_WORDS.findTitle);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: FOUND_WORDS.alreadyOnFrapp,
      }),
    );
    expect(state.select).not.toHaveBeenCalled();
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
    await press.press(FOUND_WORDS.open("Northfield"));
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
    await press.press(FOUND_WORDS.open("Northfield"));
    expect(markNames()).toEqual(["Phi Gamma Delta"]);
    await press.press(FOUND_WORDS.bringThemIn);
    expect(new Set(markNames())).toEqual(new Set(["Phi Gamma Delta"]));
    await press.press(FOUND_WORDS.share);
    expect(markNames()).toEqual(["Phi Gamma Delta"]);
  });

  it("previews the link's own house, a window waiting for whoever opens it", async () => {
    await toColour();
    state.house = newHouse();
    await press.press(FOUND_WORDS.open("Northfield"));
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
    await press.press(FOUND_WORDS.open("Northfield"));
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
    await press.press(FOUND_WORDS.open("Northfield"));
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
    await press.press(FOUND_WORDS.open("Northfield"));
    await press.press(FOUND_WORDS.bringThemIn);
    await press.press(FOUND_WORDS.copy);
    expect(words()).toContain("Couldn't copy");
    await press.press(CONTROL_WORDS.close);
    expect(words()).not.toContain(FOUND_WORDS.movingTitle);
  });

  it("closes an unshared sheet back to the open house", async () => {
    await toColour();
    state.house = newHouse();
    await press.press(FOUND_WORDS.open("Northfield"));
    await press.press(FOUND_WORDS.bringThemIn);
    await press.press(CONTROL_WORDS.close);
    expect(words()).toContain(FOUND_WORDS.bringThemIn);
    expect(words()).not.toContain(FOUND_WORDS.movingTitle);
  });

  it("says the link failed when the build's origin can't carry one, never throwing", async () => {
    state.linkThrows = true;
    await toColour();
    state.house = newHouse();
    await press.press(FOUND_WORDS.open("Northfield"));
    await press.press(FOUND_WORDS.bringThemIn);
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error", line: FOUND_WORDS.linkFailed }),
    );
    await press.press(FOUND_WORDS.share);
    expect(Share.share).not.toHaveBeenCalled();
  });

  it("holds the swipe on the colour step, and back steps back to Find", async () => {
    await toColour();
    expect(swipeHeld()).toBe(true);
    await pressBack();
    expect(words()).toContain(FOUND_WORDS.findTitle);
    expect(swipeHeld()).toBe(false);
  });

  it("steps back from the by-hand form and an on-Frapp row to the search", async () => {
    state.search.data = [LAKEVIEW];
    draw();
    await press.press(FOUND_WORDS.notListed);
    expect(swipeHeld()).toBe(true);
    await pressBack();
    expect(words()).toContain(FOUND_WORDS.notListed);
    expect(words()).not.toContain(FOUND_WORDS.byHandTitle);
    await type(FOUND_WORDS.findLabel, "Lake");
    await press.press(/Phi Gamma Delta · Lakeview/);
    await pressBack();
    expect(words()).not.toContain(FOUND_WORDS.onFrappLine);
    expect(swipeHeld()).toBe(false);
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
    await press.press(FOUND_WORDS.open("Northfield"));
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
    await press.press(FOUND_WORDS.open("Northfield"));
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
    await press.press(FOUND_WORDS.open("Northfield"));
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
    await press.press(FOUND_WORDS.open("Northfield"));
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
    await press.press(FOUND_WORDS.open("Northfield"));
    await press.press(FOUND_WORDS.bringThemIn);
    expect(words()).not.toContain(FOUND_WORDS.linkFailed);
    await press.press(FOUND_WORDS.share);
    expect(Share.share).not.toHaveBeenCalled();
  });

  describe("the start funnel (#8874)", () => {
    const KTG = {
      ...NORTHFIELD,
      org_letters: "ΚΤΓ",
      org_name: "Kappa Tau Gamma",
      chapter_designation: "Cyprus",
      university: "Cyprus-Rhodes University",
      university_short: "CRU",
    };
    const ROW = /Kappa Tau Gamma · Cyprus/;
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
    const picked = (how: string) => [
      "start-find-chapter",
      { outcome: "finished", how },
    ];
    const funnelled = () => {
      const funnel = fakeStartFunnel();
      draw(
        <FrappClientProvider client={funnel.client}>
          <FoundFlow />
        </FrappClientProvider>,
      );
      return funnel;
    };
    const pickRow = async () => {
      await type(FOUND_WORDS.findLabel, "Cyprus");
      await press.press(ROW);
    };
    const pressOpen = () => press.press(FOUND_WORDS.open("Cyprus"));

    beforeEach(() => {
      state.search.data = [KTG];
    });

    it("follows a listed chapter to an open one, and sends none of its words", async () => {
      const funnel = funnelled();
      await pickRow();
      await pressOpen();
      expect(words()).toContain(FOUND_WORDS.openTitle("Cyprus"));
      expect(funnel.events()).toEqual([
        reached("find-chapter"),
        picked("directory"),
        reached("choose-look"),
        finished("choose-look"),
        reached("open-chapter"),
        finished("open-chapter"),
      ]);
      expect(funnel.sent()).not.toMatch(typed);
    });

    it("counts a chapter typed in by hand as its own step", async () => {
      const funnel = funnelled();
      await press.press(FOUND_WORDS.notListed);
      await type(FOUND_WORDS.orgLabel, "Kappa Tau Gamma");
      await type(FOUND_WORDS.chapterLabel, "Rusty");
      await type(FOUND_WORDS.schoolLabel, "Cyprus-Rhodes University");
      await press.press(new RegExp(FOUND_WORDS.kindLabel));
      await press.press(new RegExp(ARCHETYPES.ifc.label));
      await press.press(FOUND_WORDS.next);
      expect(funnel.events()).toEqual([
        reached("find-chapter"),
        picked("by-hand"),
        reached("describe-chapter"),
        finished("describe-chapter"),
        reached("choose-look"),
      ]);
      expect(funnel.sent()).not.toMatch(typed);
    });

    it("counts a chapter already on Frapp as a stop, and the link pasted from there as a way in", async () => {
      state.search.data = [{ ...KTG, on_frapp: true }];
      const funnel = funnelled();
      await pickRow();
      await press.press(FOUND_WORDS.pasteLink);
      await type(
        JOIN_WORDS.pasteLabel,
        "https://app.frapp.live/join?token=rusty123",
      );
      await press.press(JOIN_WORDS.pasteOpen);
      expect(funnel.events()).toEqual([
        reached("find-chapter"),
        failed("find-chapter", "already_on_frapp"),
        ["start-choose-way-in", { outcome: "finished", way: "paste-link" }],
      ]);
      expect(funnel.sent()).not.toMatch(typed);
    });

    it("counts a search that fails once, not once a render", async () => {
      state.search = {
        ...state.search,
        data: undefined,
        isError: true,
        error: { statusCode: 503 },
      };
      const funnel = funnelled();
      await type(FOUND_WORDS.findLabel, "Cyprus");
      await type(FOUND_WORDS.findLabel, "Cyprus ");
      expect(funnel.events()).toEqual([
        reached("find-chapter"),
        failed("find-chapter", "server"),
      ]);
      expect(funnel.sent()).not.toMatch(typed);
    });

    it("counts a retry as another attempt at opening, not a second look", async () => {
      state.onboard.mockRejectedValueOnce({ statusCode: 429 });
      const funnel = funnelled();
      await pickRow();
      await pressOpen();
      await pressOpen();
      expect(funnel.events().slice(3)).toEqual([
        finished("choose-look"),
        reached("open-chapter"),
        failed("open-chapter", "rate_limited"),
        reached("open-chapter"),
        finished("open-chapter"),
      ]);
    });

    it("counts a row founded meanwhile, and Find as reached again", async () => {
      state.onboard.mockRejectedValueOnce({
        statusCode: 409,
        code: "chapter.already_on_frapp",
      });
      const funnel = funnelled();
      await pickRow();
      await pressOpen();
      expect(funnel.events().slice(-2)).toEqual([
        failed("open-chapter", "already_on_frapp"),
        reached("find-chapter"),
      ]);
    });

    it("counts a chapter made but not switched into as opened, and only that", async () => {
      state.select.mockImplementation(async () => false);
      const funnel = funnelled();
      await pickRow();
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
      if (state.testLab) {
        await pickRow();
        await pressOpen();
      }
      expect(funnel.events()).toEqual([]);
    });
  });
});
