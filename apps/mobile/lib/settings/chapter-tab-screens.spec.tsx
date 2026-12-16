/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { Alert } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import {
  CHAPTER_TAB_COPY,
  chapterArchetypeSwitchPatch,
} from "@repo/hooks/chapter-tab";
import { CHAPTER_PROFILE_PERMISSIONS } from "@repo/validation";
import { ARCHETYPES } from "@repo/org-archetypes";
import { SETTINGS_INDEX } from "@repo/hooks";
import { SettingAnchor } from "@/components/settings/setting-anchor";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";

/**
 * The phone's Chapter settings → Chapter part (#6027), rendered: the profile
 * on top, the Look, About the chapter and Chapter groups in web's order, and
 * the Chapter mark, Identity & founding, Organization type and Vocabulary
 * pages their rows push. The screens live under `app/`, so their spec lives
 * here (`lib/routes.spec.ts`).
 *
 * The chapter: Sigma Phi Epsilon California Eta, IFC, short name "Sig Ep",
 * birthday posts in #general.
 */
const h = vi.hoisted(() => ({
  permissions: [] as string[],
  chapter: {} as Record<string, unknown>,
  config: {} as Record<string, unknown>,
  channels: [] as unknown[],
  // The config PATCH's and the profile PATCH's `mutateAsync`: every Chapter
  // form awaits its save, so a failure after leaving still keeps the draft.
  patchConfig: vi.fn<(diff: unknown) => Promise<unknown>>(),
  updateChapter: vi.fn<(body: unknown) => Promise<unknown>>(),
  removeLogo: vi.fn(),
  birthdaySheet: null as null | {
    options: { value: string | null; label: string }[];
    onSelect: (value: string | null) => void;
  },
}));

// An arrival from outside hands off to the new Frapp (3F10); these cases
// open today's screen from inside the app (`link-arrival.spec.ts`).
vi.mock("@/lib/links/link-handoff", () => ({
  useLinkHandoff: () => false,
  useTaskLinkHandoff: () => false,
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});

const ok = (data: unknown) => ({
  data,
  isPending: data === undefined,
  isSuccess: data !== undefined,
  isError: false,
  isFetching: false,
  isRefetching: false,
  error: null,
  refetch: vi.fn(),
});

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  usePermissionList: () => h.permissions,
  useCurrentChapter: () => ok(h.chapter),
  useOrgConfig: (options?: { enabled?: boolean }) =>
    ok(options?.enabled === false ? undefined : h.config),
  usePatchOrgConfig: () => ({
    mutate: vi.fn(),
    mutateAsync: h.patchConfig,
    isPending: false,
  }),
  useUpdateChapter: () => ({
    mutate: vi.fn(),
    mutateAsync: h.updateChapter,
    isPending: false,
  }),
  useChannels: () => ok(h.channels),
  useChapterChatBackground: () =>
    ok({ background: "midnight", photo_url: null }),
  useGeofences: () => ok([]),
  useAiConsent: () => ({ data: null }),
  useAiChapterSettings: () => ok(undefined),
  useUpdateAiChapterSettings: () => ({ mutate: vi.fn(), isPending: false }),
  useCategories: () => ok([]),
  useRoles: () => ok([]),
  usePledgeClasses: () => ok([]),
  useCustomFields: () => ok([]),
  useChannelAccessOptions: () => ok([]),
  useRequestChapterLogoUploadUrl: () => ({ mutateAsync: vi.fn() }),
  useConfirmChapterLogo: () => ({ mutateAsync: vi.fn() }),
  useRemoveChapterLogo: () => ({ mutate: h.removeLogo, isPending: false }),
}));

vi.mock("@/components/settings/accent-sheet", async () => {
  const React = await import("react");
  return {
    AccentSheet: React.forwardRef(function AccentSheet() {
      return null;
    }),
  };
});
vi.mock("@/components/settings/chat-background-sheet", async () => {
  const React = await import("react");
  return {
    ChatBackgroundSheet: React.forwardRef(function ChatBackgroundSheet() {
      return null;
    }),
  };
});
vi.mock("@/components/option-sheet", async () => {
  const React = await import("react");
  return {
    OptionSheet: React.forwardRef(function OptionSheet(
      props: NonNullable<typeof h.birthdaySheet>,
      ref: React.Ref<{ present: () => void }>,
    ) {
      h.birthdaySheet = props;
      React.useImperativeHandle(ref, () => ({ present: vi.fn() }));
      return null;
    }),
  };
});
vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({
    accent: "#CB9FFF",
    accentPrimary: "#8E4EC6",
    accentOnPrimary: "#FFFFFF",
    logoUrl: null,
    chapterName: null,
  }),
}));

import ChapterSettingsScreen from "@/app/(app)/chapter-settings";
import ChapterMarkScreen from "@/app/(app)/chapter-mark";
import ChapterIdentityScreen from "@/app/(app)/chapter-identity";
import ChapterTypeScreen from "@/app/(app)/chapter-type";
import ChapterVocabularyScreen from "@/app/(app)/chapter-vocabulary";

const OFFICER = [
  "chapter-config:view",
  "chapter-config:manage",
  ...CHAPTER_PROFILE_PERMISSIONS,
];
const READER = ["chapter-config:view"];

const mounted: ReactTestRenderer[] = [];
function render(element: React.ReactElement): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<FrappThemeProvider>{element}</FrappThemeProvider>);
  });
  mounted.push(tree);
  return tree;
}

const pressable = (tree: ReactTestRenderer, label: string) =>
  tree.root.find(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );
const hasPressable = (tree: ReactTestRenderer, label: string) =>
  tree.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  ).length > 0;
const field = (tree: ReactTestRenderer, label: string) =>
  tree.root.find(
    (node) =>
      (node.type as unknown) === "TextInput" &&
      node.props.accessibilityLabel === label,
  );
const type = (tree: ReactTestRenderer, label: string, text: string) =>
  act(() => field(tree, label).props.onChangeText(text));
/** Leaving the field, which saves it (#6033). */
const leave = (tree: ReactTestRenderer, label: string) =>
  act(async () => field(tree, label).props.onBlur());
/** Types into the field and leaves it. */
const enter = async (tree: ReactTestRenderer, label: string, text: string) => {
  type(tree, label, text);
  await leave(tree, label);
};
/** No Save button is left on the screen (#6033). */
const hasSave = (tree: ReactTestRenderer) =>
  tree.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      /^Save/.test(String(node.props.accessibilityLabel ?? "")),
  ).length > 0;

/** The text's position in the screen, failing when it isn't there. */
const at = (text: string, needle: string) => {
  const index = text.indexOf(needle);
  expect(index, needle).toBeGreaterThanOrEqual(0);
  return index;
};

beforeEach(() => {
  vi.clearAllMocks();
  h.patchConfig.mockReset().mockResolvedValue({});
  h.updateChapter.mockReset().mockResolvedValue({});
  vi.mocked(useLocalSearchParams).mockReturnValue({});
  h.permissions = OFFICER;
  h.chapter = {
    name: "Sigma Phi Epsilon California Eta",
    university: "UCLA",
    donation_url: "",
    logo_url: null,
    enabled_modules: {},
  };
  h.config = {
    org_archetype: "ifc",
    vocabulary: {},
    branding: {
      short_name: "Sig Ep",
      greek_letters: "ΣΦΕ",
      designation: "California Eta",
      founded_at: 1901,
    },
    birthday_channel_id: "c-general",
    members_can_change_name: false,
  };
  h.channels = [
    { id: "c-general", name: "general", type: "PUBLIC", archived_at: null },
    { id: "c-exec", name: "exec", type: "PRIVATE", archived_at: null },
  ];
  h.birthdaySheet = null;
});

afterEach(() => {
  act(() => {
    for (const tree of mounted.splice(0)) tree.unmount();
  });
  dropAllKeptDrafts();
});

describe("Chapter settings → Chapter (#6027)", () => {
  it("draws web's Chapter tab in web's order, each row with its value", () => {
    h.permissions = [...OFFICER, "members:view"];
    h.chapter = { ...h.chapter, enabled_modules: { geofences: true } };
    const text = screenText(render(<ChapterSettingsScreen />));
    const order = [
      "Chapter name",
      "University",
      "Donation link (optional)",
      "Look",
      "Chapter mark",
      "Chapter accent",
      "Chat background",
      "About the chapter",
      "Identity & founding",
      "Organization type",
      "Vocabulary",
      "Birthday posts",
      "Members can change their own name",
      // The row, not the About footnote's mention of it.
      "\nLogs",
      // Modules last, in web's rail order (#6030).
      "\nModules",
      "\nStudy zones",
    ].map((needle) => at(text, needle));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(text).toContain("Chapter mark\nSig Ep");
    expect(text).toContain("Identity & founding\nCalifornia Eta");
    expect(text).toContain("Organization type\nIFC");
    expect(text).toContain("Vocabulary\nDefaults");
    expect(text).toContain("Birthday posts\n#general");
  });

  it("opens each row's page", () => {
    const tree = render(<ChapterSettingsScreen />);
    const push = vi.mocked(useRouter)().push;
    for (const [label, route] of [
      ["Chapter mark", "/chapter-mark"],
      ["Identity & founding", "/chapter-identity"],
      ["Organization type", "/chapter-type"],
      ["Vocabulary", "/chapter-vocabulary"],
    ] as const) {
      act(() => pressable(tree, label).props.onPress());
      expect(push).toHaveBeenLastCalledWith(route);
    }
  });

  it("saves a profile field on its own when it's left, only that field, trimmed (#6033)", async () => {
    const tree = render(<ChapterSettingsScreen />);
    expect(hasSave(tree)).toBe(false);
    await leave(tree, "University");
    expect(h.updateChapter).not.toHaveBeenCalled();
    await enter(tree, "University", " Rensselaer ");
    expect(h.updateChapter).toHaveBeenCalledTimes(1);
    expect(h.updateChapter).toHaveBeenCalledWith({ university: "Rensselaer" });
  });

  it("says Saved once the profile lands, and why when it doesn't", async () => {
    const tree = render(<ChapterSettingsScreen />);
    await enter(tree, "Chapter name", "Sigma Phi Epsilon Cal Eta");
    expect(screenText(tree)).toContain("Saved");
    h.updateChapter.mockRejectedValueOnce(new Error("offline"));
    await enter(tree, "University", "Rensselaer");
    expect(screenText(tree)).toContain(
      "Couldn't save the chapter profile. Try again.",
    );
    // The typed text stays for another try.
    expect(field(tree, "University").props.value).toBe("Rensselaer");
  });

  it("puts the saved name back when it's left blank", async () => {
    const tree = render(<ChapterSettingsScreen />);
    await enter(tree, "Chapter name", "  ");
    expect(h.updateChapter).not.toHaveBeenCalled();
    expect(field(tree, "Chapter name").props.value).toBe(
      "Sigma Phi Epsilon California Eta",
    );
  });

  it("shows a member who can't edit every value, and opens no sheet for them", () => {
    h.permissions = READER;
    const tree = render(<ChapterSettingsScreen />);
    const text = screenText(tree);
    expect(field(tree, "Chapter name").props.editable).toBe(false);
    expect(field(tree, "Chapter name").props.value).toBe(
      "Sigma Phi Epsilon California Eta",
    );
    expect(text).toContain(CHAPTER_TAB_COPY.readOnly);
    expect(hasSave(tree)).toBe(false);
    expect(text).toContain(
      `Birthday posts\n${CHAPTER_TAB_COPY.rowReadOnly}\n#general`,
    );
    expect(hasPressable(tree, "Birthday posts")).toBe(false);
    // A page row still opens, read-only, so its values can be read.
    act(() => pressable(tree, "Identity & founding").props.onPress());
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/chapter-identity",
    );
  });

  it("saves the birthday channel the moment it's picked", () => {
    render(<ChapterSettingsScreen />);
    expect(h.birthdaySheet?.options.map((o) => o.label)).toEqual([
      "Off",
      "#general",
    ]);
    act(() => h.birthdaySheet?.onSelect(null));
    expect(h.patchConfig).toHaveBeenCalledWith({ birthday_channel_id: null });
  });

  it("never calls a saved channel removed before the list loads", () => {
    h.channels = undefined as unknown as unknown[];
    const text = screenText(render(<ChapterSettingsScreen />));
    expect(text).not.toContain("A removed channel");
  });

  it("reads a channel that can't take the posts as paused", () => {
    h.config = { ...h.config, birthday_channel_id: "c-exec" };
    const text = screenText(render(<ChapterSettingsScreen />));
    expect(text).toContain("#exec (paused)");
    expect(text).toContain("Paused: pick another channel, or turn them off.");
  });
});

describe("Chapter settings → Identity & founding (#6027)", () => {
  it("saves a field on its own when it's left, sending only that field (#6033)", async () => {
    const tree = render(<ChapterIdentityScreen />);
    expect(hasSave(tree)).toBe(false);
    await enter(tree, "School (short)", "UCLA");
    expect(h.patchConfig).toHaveBeenCalledWith({
      branding: { school_short: "UCLA" },
    });
  });

  it("won't remove a saved founded year, and says why", async () => {
    const tree = render(<ChapterIdentityScreen />);
    await enter(tree, "Founded year", "");
    expect(h.patchConfig).not.toHaveBeenCalled();
    expect(screenText(tree)).toContain(
      "A founded year can't be removed once saved.",
    );
  });

  it("sends nothing for a year out of range, and saves one in range", async () => {
    const tree = render(<ChapterIdentityScreen />);
    await enter(tree, "Founded year", "19");
    expect(h.patchConfig).not.toHaveBeenCalled();
    expect(screenText(tree)).toContain("Enter a year between 1776 and");
    await enter(tree, "Founded year", "1903");
    expect(h.patchConfig).toHaveBeenCalledWith({
      branding: { founded_at: 1903 },
    });
  });

  it("never draws FIJI's letters", () => {
    h.chapter = { ...h.chapter, name: "Phi Gamma Delta Tau Nu" };
    const text = screenText(render(<ChapterIdentityScreen />));
    expect(text).not.toContain("Greek letters");
    expect(text).toContain("Chapter designation");
  });

  it("is read-only for a member who can't save it", () => {
    h.permissions = READER;
    const tree = render(<ChapterIdentityScreen />);
    expect(field(tree, "Chapter designation").props.editable).toBe(false);
    expect(hasSave(tree)).toBe(false);
    expect(screenText(tree)).toContain(CHAPTER_TAB_COPY.readOnly);
  });
});

describe("Chapter settings → Organization type (#6027)", () => {
  it("asks before switching, then resets to the type's defaults", async () => {
    const tree = render(<ChapterTypeScreen />);
    act(() => pressable(tree, "NPHC / Divine Nine").props.onPress());
    const [title, , buttons] = vi.mocked(Alert.alert).mock.calls[0]!;
    expect(title).toBe("Switch to NPHC / Divine Nine?");
    const confirm = (buttons as { text: string; onPress: () => void }[]).find(
      (b) => b.text === CHAPTER_TAB_COPY.typeConfirmAction,
    );
    expect(h.patchConfig).not.toHaveBeenCalled();
    await act(async () => confirm!.onPress());
    expect(h.patchConfig).toHaveBeenCalledWith(
      chapterArchetypeSwitchPatch("nphc"),
    );
  });

  it("lists all eight types, the current one marked", () => {
    const tree = render(<ChapterTypeScreen />);
    const text = screenText(tree);
    const labels = Object.values(ARCHETYPES).map((a) => a.label);
    expect(labels).toHaveLength(8);
    for (const label of labels) expect(text).toContain(label);
    const current = tree.root.find(
      (node) =>
        node.props.accessibilityValue === "Current" &&
        node.props.label === "IFC Fraternity",
    );
    expect(current).toBeTruthy();
  });

  it("lists the eight types read-only for a member who can't switch", () => {
    h.permissions = READER;
    const tree = render(<ChapterTypeScreen />);
    const text = screenText(tree);
    expect(text).toContain(CHAPTER_TAB_COPY.rowReadOnly);
    // A row that opens nothing is drawn without a press at all.
    expect(hasPressable(tree, "NPHC / Divine Nine")).toBe(false);
    expect(text).toContain("NPHC / Divine Nine");
  });
});

describe("Chapter settings → Vocabulary (#6027)", () => {
  it("shows the type's word where a word is blank, and saves a word on its own", async () => {
    const tree = render(<ChapterVocabularyScreen />);
    expect(hasSave(tree)).toBe(false);
    expect(field(tree, "New member term").props.placeholder).toBe("New member");
    await enter(tree, "Role tier", " Board ");
    // That word alone, so another officer's newer words are never re-sent.
    expect(h.patchConfig).toHaveBeenCalledWith({
      vocabulary: { tier: "Board" },
    });
  });

  it("saves a word typed and not left when the officer goes back", () => {
    const first = render(<ChapterVocabularyScreen />);
    type(first, "Cohort label", "Line");
    act(() => first.unmount());
    mounted.splice(mounted.indexOf(first), 1);
    expect(h.patchConfig).toHaveBeenCalledWith({
      vocabulary: { class: "Line" },
    });
  });

  it("is read-only for a member who can't manage it", () => {
    h.permissions = READER;
    const tree = render(<ChapterVocabularyScreen />);
    expect(field(tree, "Role tier").props.editable).toBe(false);
    expect(hasSave(tree)).toBe(false);
    expect(screenText(tree)).toContain(CHAPTER_TAB_COPY.readOnly);
  });

  it("sends a cleared word as empty, so the type's word comes back", async () => {
    h.config = { ...h.config, vocabulary: { pledge: "Associate" } };
    const tree = render(<ChapterVocabularyScreen />);
    await enter(tree, "New member term", "");
    expect(h.patchConfig).toHaveBeenCalledWith({
      vocabulary: { pledge: "" },
    });
  });
});

describe("Chapter settings → Chapter mark (#6027)", () => {
  it("saves the short name on its own, sending only it (#6033)", async () => {
    const tree = render(<ChapterMarkScreen />);
    expect(hasSave(tree)).toBe(false);
    await enter(tree, "Short name", "SigEp");
    expect(h.patchConfig).toHaveBeenCalledWith({
      branding: { short_name: "SigEp" },
    });
  });

  it("reads the short name and the switch, unchangeable, for a member who can't manage", () => {
    h.permissions = READER;
    const tree = render(<ChapterMarkScreen />);
    expect(field(tree, "Short name").props.editable).toBe(false);
    const toggle = tree.root.find(
      (node) =>
        node.props.accessibilityLabel === "Show Greek letters" &&
        typeof node.props.onValueChange === "function",
    );
    expect(toggle.props.disabled).toBe(true);
    expect(screenText(tree)).toContain(CHAPTER_TAB_COPY.readOnly);
  });

  it("saves the letters switch the moment it's flipped, and says why it didn't", async () => {
    const tree = render(<ChapterMarkScreen />);
    const toggle = () =>
      tree.root.find(
        (node) =>
          node.props.accessibilityLabel === "Show Greek letters" &&
          typeof node.props.onValueChange === "function",
      );
    await act(async () => toggle().props.onValueChange(false));
    expect(h.patchConfig).toHaveBeenCalledWith({
      branding: { show_greek_letters: false },
    });
    h.patchConfig.mockRejectedValueOnce(new Error("offline"));
    await act(async () => toggle().props.onValueChange(false));
    expect(screenText(tree)).toContain("Couldn't save the mark. Try again.");
  });

  it("gives FIJI no letters switch", () => {
    h.chapter = { ...h.chapter, name: "Phi Gamma Delta Tau Nu" };
    const text = screenText(render(<ChapterMarkScreen />));
    expect(text).not.toContain("Show Greek letters");
    expect(text).toContain("Short name");
  });

  it("asks before removing the logo", () => {
    h.chapter = { ...h.chapter, logo_url: "https://x/logo.png" };
    const tree = render(<ChapterMarkScreen />);
    act(() => pressable(tree, "Remove logo").props.onPress());
    expect(vi.mocked(Alert.alert).mock.calls[0]![0]).toBe("Remove the logo?");
    expect(h.removeLogo).not.toHaveBeenCalled();
  });

  it("tells a member without the profile permissions who sets the logo", () => {
    h.permissions = READER;
    const tree = render(<ChapterMarkScreen />);
    expect(screenText(tree)).toContain(
      `Logo\n${CHAPTER_TAB_COPY.rowReadOnly}\nNone`,
    );
    expect(hasPressable(tree, "Upload logo")).toBe(false);
  });
});

describe("Chapter settings fields that save on their own (#6033)", () => {
  const rerender = (tree: ReactTestRenderer, element: React.ReactElement) =>
    act(() => tree.update(<FrappThemeProvider>{element}</FrappThemeProvider>));

  it("keeps the typed text when a save fails, through the optimistic write and its rollback", async () => {
    const tree = render(<ChapterIdentityScreen />);
    type(tree, "School (short)", "UCLA");
    h.patchConfig.mockImplementation(async (diff) => {
      const before = h.config;
      // usePatchOrgConfig writes the merged config before the server answers
      // and puts the old one back when it refuses.
      h.config = {
        ...before,
        branding: {
          ...(before.branding as object),
          ...(diff as { branding: object }).branding,
        },
      };
      rerender(tree, <ChapterIdentityScreen />);
      h.config = before;
      rerender(tree, <ChapterIdentityScreen />);
      throw new Error("offline");
    });
    await leave(tree, "School (short)");
    expect(field(tree, "School (short)").props.value).toBe("UCLA");
    expect(screenText(tree)).toContain(
      "Couldn't save the identity. Try again.",
    );
  });

  it("keeps an edit whose save fails after the officer left, and brings it back with why", async () => {
    let fail!: (error: Error) => void;
    h.patchConfig.mockImplementationOnce(
      () => new Promise((_resolve, reject) => (fail = reject)),
    );
    const first = render(<ChapterVocabularyScreen />);
    type(first, "Cohort label", "Line");
    act(() => first.unmount());
    mounted.splice(mounted.indexOf(first), 1);
    await act(async () => fail(new Error("offline")));
    const again = render(<ChapterVocabularyScreen />);
    expect(field(again, "Cohort label").props.value).toBe("Line");
    expect(screenText(again)).toContain(
      "Couldn't save the vocabulary. Try again.",
    );
    // Leaving the field then saves it.
    await leave(again, "Cohort label");
    expect(h.patchConfig).toHaveBeenLastCalledWith({
      vocabulary: { class: "Line" },
    });
  });

  it("keeps a refused year left on the way out, with what's wrong", () => {
    const first = render(<ChapterIdentityScreen />);
    type(first, "Founded year", "19");
    act(() => first.unmount());
    mounted.splice(mounted.indexOf(first), 1);
    expect(h.patchConfig).not.toHaveBeenCalled();
    const again = render(<ChapterIdentityScreen />);
    expect(field(again, "Founded year").props.value).toBe("19");
    expect(screenText(again)).toContain("Enter a year between 1776 and");
  });

  it("lets a kept edit go once another officer has changed the value", async () => {
    h.patchConfig.mockRejectedValueOnce(new Error("offline"));
    const first = render(<ChapterVocabularyScreen />);
    type(first, "Cohort label", "Line");
    await act(async () => first.unmount());
    mounted.splice(mounted.indexOf(first), 1);
    h.config = { ...h.config, vocabulary: { class: "Pledge class" } };
    const again = render(<ChapterVocabularyScreen />);
    expect(field(again, "Cohort label").props.value).toBe("Pledge class");
  });

  it("takes another officer's save into a field that isn't being edited", () => {
    const tree = render(<ChapterVocabularyScreen />);
    h.config = { ...h.config, vocabulary: { tier: "Council" } };
    rerender(tree, <ChapterVocabularyScreen />);
    expect(field(tree, "Role tier").props.value).toBe("Council");
  });

  it("keeps what's being typed when another officer's save arrives", () => {
    const tree = render(<ChapterVocabularyScreen />);
    type(tree, "New member term", "Associate");
    h.config = { ...h.config, vocabulary: { tier: "Council" } };
    rerender(tree, <ChapterVocabularyScreen />);
    expect(field(tree, "New member term").props.value).toBe("Associate");
    expect(field(tree, "Role tier").props.value).toBe("Council");
  });
});

describe("Settings search lands on the Chapter tab's rows (#6027)", () => {
  const SCREENS = {
    "/chapter-settings": ChapterSettingsScreen,
    "/chapter-mark": ChapterMarkScreen,
    "/chapter-identity": ChapterIdentityScreen,
    "/chapter-vocabulary": ChapterVocabularyScreen,
  } as const;

  it("finds every chapter-only entry's anchor on its screen", () => {
    // The module screens' entries carry no anchor: they open the screen
    // (`module-settings-screens.spec.tsx`).
    const entries = SETTINGS_INDEX.filter(
      (e) => e.phone?.chapterOnly && e.phone.anchor,
    );
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      const Screen = SCREENS[entry.phone!.screen as keyof typeof SCREENS];
      expect(Screen, entry.id).toBeDefined();
      const tree = render(<Screen />);
      const anchors = tree.root
        .findAllByType(SettingAnchor)
        .map((node) => node.props.id);
      expect(anchors, entry.id).toContain(entry.phone!.anchor);
    }
  });
});
