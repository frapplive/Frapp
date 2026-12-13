import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import { Share } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({
  active: null as string | null,
  search: { data: [] as unknown[], isPending: false, isError: false },
  onboard: vi.fn<(body: unknown) => Promise<unknown>>(async () => ({
    id: "ch-north",
  })),
  select: vi.fn<(id: string) => Promise<boolean>>(async () => true),
  house: undefined as unknown,
  channels: [] as unknown[],
  mine: {
    data: { token: "tok-marcus" } as unknown,
    isSuccess: true,
    isError: false,
  },
  makeLink: vi.fn(),
  pickLogo: vi.fn(async (): Promise<unknown> => ({ status: "cancelled" })),
  setLogo: vi.fn(async (): Promise<unknown> => ({ status: "updated" })),
  searched: [] as string[],
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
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
    useMyChapterLinkShare: () => state.mine,
    useCreateChapterLink: () => ({ mutate: state.makeLink, isError: false }),
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ status: "authenticated" }),
}));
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

import { FOUND_WORDS, JOIN_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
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
    state.search = { data: [], isPending: false, isError: false };
    state.house = undefined;
    state.channels = [];
    state.mine = {
      data: { token: "tok-marcus" },
      isSuccess: true,
      isError: false,
    };
    state.searched = [];
    state.onboard.mockImplementation(async () => ({ id: "ch-north" }));
    state.select.mockImplementation(async () => true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  function draw() {
    const client = new QueryClient();
    act(() => {
      tree = create(
        <QueryClientProvider client={client}>
          <FrappUi>
            <FoundFlow />
          </FrappUi>
        </QueryClientProvider>,
      );
    });
    return screenText(tree!);
  }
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
    await press.press(/Phi Gamma Delta Northfield/);
  }

  it("opens on Find your chapter, Frapp speaking over the blueprint", () => {
    const text = draw();
    expect(text).toContain(FOUND_WORDS.eyebrow);
    expect(text).toContain(FOUND_WORDS.findTitle);
    expect(text).toContain(FOUND_WORDS.notListed);
    expect(
      tree!.root.findAll((n) => n.props.testID === "house-blueprint"),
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

  it("leads a row already on Frapp to joining, never founding", async () => {
    state.search.data = [LAKEVIEW];
    draw();
    await type(FOUND_WORDS.findLabel, "Lake");
    await press.press(/Phi Gamma Delta Lakeview/);
    expect(words()).toContain(
      FOUND_WORDS.onFrappTitle("Phi Gamma Delta Lakeview"),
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
    // The gable's mark takes the colour too.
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
    expect(words()).toContain(FOUND_WORDS.alreadyOnFrapp);
    expect(state.select).not.toHaveBeenCalled();
  });

  it("Later goes into the app, the flow ended", async () => {
    await toColour();
    state.house = newHouse();
    await press.press(FOUND_WORDS.open("Northfield"));
    await press.press(FOUND_WORDS.later);
    expect(router.replace).toHaveBeenCalledWith("/x/chat");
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
    expect(router.replace).toHaveBeenCalledWith("/x/chat");
    expect(router.push).toHaveBeenCalledWith(
      expect.stringContaining("channel=c-ann"),
    );
  });

  it("makes the chapter link when the new chapter has none yet", async () => {
    state.mine = { data: null, isSuccess: true, isError: false };
    await toColour();
    state.house = newHouse();
    await press.press(FOUND_WORDS.open("Northfield"));
    await press.press(FOUND_WORDS.bringThemIn);
    expect(state.makeLink).toHaveBeenCalledTimes(1);
    await press.press(FOUND_WORDS.share);
    expect(Share.share).not.toHaveBeenCalled();
  });
});
