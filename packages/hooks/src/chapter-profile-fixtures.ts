import { getArchetype } from "@repo/org-archetypes";

/*
 * What both apps' Chapter profile specs (web's `chapter-profile-page.spec`
 * and the phone's `chapter-profile-screen.spec`) build alike: the settings
 * `useChapterProfileSettings` reads, a failed read, the page's words in
 * their order, and the mocked hooks. Each spec keeps its own assertions.
 */

type Fn = (...args: never[]) => unknown;

/** Northfield's profile as `useChapterProfileSettings` reads it, with `over` on top. */
export function chapterProfileSettingsFixture(
  refetch: { chapter: Fn; config: Fn },
  over: Record<string, unknown> = {},
) {
  return {
    chapterQuery: {
      data: { name: "Northfield" },
      isError: false,
      isFetching: false,
      refetch: refetch.chapter,
    },
    configQuery: {
      data: {},
      isError: false,
      isFetching: false,
      refetch: refetch.config,
    },
    canManage: true,
    canEditProfile: true,
    profile: {
      name: "Northfield",
      university: "Northfield State University",
      donation_url: "",
    },
    name: "Northfield",
    logoUrl: null,
    accent: "#5B2C83",
    orgName: null,
    branding: { designation: "California Eta", founded_at: 1901 },
    lettersHidden: false,
    archetype: getArchetype("ifc"),
    vocabulary: {},
    ...over,
  };
}

/** A read that failed with a 503, offering `refetch` as Try again. */
export function failedChapterRead(refetch: Fn) {
  return { isError: true, error: { status: 503 }, isFetching: false, refetch };
}

/** The page's fields and rows, each with its value, in the board's order. */
export const CHAPTER_PROFILE_OVERVIEW_WORDS = [
  "Name",
  "University",
  "Donation link",
  "Look",
  "Chapter mark",
  "Accent color",
  "Purple",
  "Chat background",
  "Plain",
  "About the chapter",
  "Identity and founding",
  "California Eta",
  "School and council",
  "Interfraternity Council",
  "Vocabulary",
  "Defaults",
] as const;

/**
 * The hooks both specs mock alike, reading `state` when called. Import it
 * inside the `vi.mock` factory (`await import(...)`), which is hoisted.
 */
export function chapterProfileHookMocks(state: {
  settings: unknown;
  update: Fn;
  patch: Fn;
  setBackground: Fn;
  holiday: Fn;
}) {
  return {
    useChapterProfileSettings: () => state.settings,
    useUpdateChapter: () => ({ mutateAsync: state.update, isPending: false }),
    usePatchOrgConfig: () => ({ mutateAsync: state.patch, isPending: false }),
    usePendingConfigKeys: () => new Set(),
    useSetChapterChatBackground: () => ({
      mutateAsync: state.setBackground,
      isPending: false,
    }),
    useSetChatBackgroundHolidaySeason: () => ({ mutate: state.holiday }),
  };
}
