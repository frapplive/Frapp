import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Recruitment's code at the table on the phone (#6457 step 3G10, #7502;
 * R14Signups), web's Sign-ups (`recruitment-page.spec.tsx`) and
 * `form-code.spec.tsx` as one screen: the codes in a picker, the picked code's
 * card with Copy, Full screen and Print, Share in the bar, today's sign-ups
 * newest first (each opens the prospect), and the gate (`rush:view` and the
 * module, or back).
 */
const state = vi.hoisted(() => ({
  entry: {
    term: "Recruitment",
    access: {},
    show: true,
    settled: true,
  } as Record<string, unknown>,
  settings: {} as Record<string, unknown>,
  pipeline: {} as Record<string, unknown>,
  update: vi.fn(),
  hold: { hold: null as string | null, chatOnly: false },
  print: vi.fn(),
  shared: vi.fn(),
  toast: vi.fn(),
  awake: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  errorToast: state.toast,
}));
vi.mock("@/lib/share-remote-file", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  shareRemoteFile: state.shared,
}));
vi.mock("expo-keep-awake", () => ({ useKeepAwake: state.awake }));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({ data: { name: "Theta Delta", logo_url: null } }),
}));
vi.mock("@repo/hooks/rush-entry", () => ({
  useRushEntry: () => state.entry,
}));
vi.mock("@repo/hooks/use-interest-form", () => ({
  useInterestFormSettings: (options: { enabled: boolean }) =>
    options.enabled ? state.settings : {},
  useSignUpPage: () => ({ mutateAsync: state.print }),
  useUpdateInterestForm: () => ({ mutate: state.update, isPending: false }),
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => state.hold,
}));
vi.mock("@repo/hooks/use-rush-pipeline", () => ({
  useRushPipeline: () => state.pipeline,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
}));

import { Platform, Share } from "react-native";
import { useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { RUSH_SIGNUPS_WORDS as WORDS } from "@repo/hooks/rush-signups";
import { FORM_CODE_WORDS } from "@repo/hooks/form-code";
import { drawQr } from "@repo/formatting/qr";
import { CONTROL_WORDS, EMPTY_PLACES } from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { SignupsScreen } from "@/frapp/recruitment/signups-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { keptList } from "@/test/kept-list";
import { screenText } from "@/test/screen-text";

/** A fixed today, at noon local time, so the day is the same in every zone. */
const NOW = new Date(2026, 11, 10, 12, 0, 0);

/** A local time `days` from the fixed today, as the read's ISO string. */
function at(days: number, hour: number, minute = 0): string {
  return new Date(2026, 11, 10 + days, hour, minute, 0).toISOString();
}

const FORM = {
  offered: true,
  form: { slug: "k3mz8qpt2a", path: "/f/k3mz8qpt2a", is_open: true },
  labels: [
    { id: "l1", label: "quad-table", path: "/f/k3mz8qpt2a?src=quad-table" },
    { id: "l2", label: "fair-booth", path: "/f/k3mz8qpt2a?src=fair-booth" },
  ],
};

/** One who signed up on the form then, or who a member added. */
const prospect = (id: string, name: string, when: string, origin = "pnm") => ({
  id,
  display_name: name,
  created_at: when,
  origin,
  sign_up:
    origin === "pnm"
      ? { at: when, class_year: null, referrer_name: null }
      : null,
  possible_duplicate_id: null as string | null,
});

const CANDIDATES = [
  prospect("c1", "Ava Lindqvist", at(0, 9, 15)),
  prospect("c2", "Ben Okafor", at(0, 11, 40)),
  prospect("c3", "Cara Mendes", at(-1, 18, 0)),
  prospect("c4", "Dev Patel", at(0, 10, 5), "manual"),
  prospect("c5", "Eli Novak", at(0, 8, 0)),
  prospect("c6", "Fay Ito", at(0, 7, 30)),
  prospect("c7", "Gus Lane", at(0, 7, 0)),
];

let tree: ReactTestRenderer | undefined;
const draw = async () => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <SignupsScreen />
      </FrappUi>,
    );
  });
};
const text = () => screenText(tree!);
const pressable = (label: string | RegExp) =>
  tree!.root.find(
    (each) =>
      typeof each.props.onPress === "function" &&
      typeof each.props.accessibilityLabel === "string" &&
      (typeof label === "string"
        ? each.props.accessibilityLabel === label
        : label.test(each.props.accessibilityLabel)),
  );
const labels = () =>
  tree!.root
    .findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        typeof node.props.accessibilityLabel === "string",
    )
    .map((node) => node.props.accessibilityLabel as string);
const press = async (label: string | RegExp) => {
  const node = pressable(label);
  await act(async () =>
    node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
  );
};
/** The codes on screen, each by what a screen reader hears for it. */
const codes = () => [
  ...new Set(
    tree!.root
      .findAll(
        (node) =>
          node.props.accessibilityRole === "image" &&
          /^QR code for/.test(node.props.accessibilityLabel ?? ""),
      )
      .map((node) => node.props.accessibilityLabel as string),
  ),
];
const SRC = `${webAppOrigin()}/f/k3mz8qpt2a`;
/** Whether the code drawn is the one that carries this address. */
const carries = (url: string) =>
  tree!.root.findAll(
    (node) => node.props.d === drawQr(url, { mark: true }).path,
  ).length > 0;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  state.print.mockResolvedValue("https://files.test/page.pdf");
  state.shared.mockResolvedValue(true);
  state.entry = {
    term: "Recruitment",
    access: {},
    show: true,
    settled: true,
  };
  state.settings = {
    data: FORM,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  };
  state.pipeline = {
    data: { stages: [], candidates: CANDIDATES },
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  };
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

describe("Recruitment's code at the table on the phone", () => {
  it("keeps where it was scrolled (#8669)", async () => {
    await draw();
    expect(keptList(tree!)).toBe("recruitment:signups");
  });

  it("opens on the first code, with its QR code and link", async () => {
    await draw();
    const url = `${SRC}?src=quad-table`;
    expect(labels()).toContain(`${WORDS.codes}, Quad table`);
    expect(codes()).toEqual([FORM_CODE_WORDS.qrFor("Quad table")]);
    expect(carries(url)).toBe(true);
    expect(text()).toContain(SRC.replace(/^https?:\/\//, ""));
  });

  it("picks another code, and the link with no code, from the picker", async () => {
    await draw();
    await press(`${WORDS.codes}, Quad table`);
    // Each code in the API's order, then the link with no code.
    const options = tree!.root
      .findAll((node) => node.props.accessibilityRole === "radio")
      .map((node) => node.props.accessibilityLabel as string);
    expect(options).toEqual(["Quad table", "Fair booth", WORDS.noCode]);
    await press("Fair booth");
    expect(codes()).toEqual([FORM_CODE_WORDS.qrFor("Fair booth")]);
    expect(carries(`${SRC}?src=fair-booth`)).toBe(true);
    await press(`${WORDS.codes}, Fair booth`);
    await press(WORDS.noCode);
    expect(carries(SRC)).toBe(true);
  });

  it("says a closed form is closed, and opens it for a role that may", async () => {
    await draw();
    expect(text()).not.toContain(WORDS.shut);
    state.settings = {
      ...state.settings,
      data: { ...FORM, form: { ...FORM.form, is_open: false } },
    };
    await draw();
    expect(text()).toContain(WORDS.shut);
    expect(labels()).not.toContain(WORDS.openForm);
    state.entry = { ...state.entry, access: { manage: true } };
    await draw();
    await press(WORDS.openForm);
    expect(state.update).toHaveBeenCalledWith(
      { is_open: true },
      expect.anything(),
    );
    act(() => state.update.mock.lastCall![1].onError(new Error("boom")));
    expect(state.toast).toHaveBeenCalled();
    // A chat-only chapter has nothing to press.
    state.hold = { hold: null, chatOnly: true };
    await draw();
    expect(labels()).not.toContain(WORDS.openForm);
    state.hold = { hold: null, chatOnly: false };
  });

  it("draws no picker when the form has only the link with no code", async () => {
    state.settings = { ...state.settings, data: { ...FORM, labels: [] } };
    await draw();
    expect(labels().some((label) => label.startsWith(WORDS.codes))).toBe(false);
    expect(codes()).toEqual([FORM_CODE_WORDS.qrFor(WORDS.noCode)]);
  });

  it("copies the link and shares it", async () => {
    await draw();
    const url = `${SRC}?src=quad-table`;
    await press(FORM_CODE_WORDS.copyLink);
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(url);
    const { main } = tree!.root.find((node) => node.props.bar?.main).props.bar;
    expect(main.label).toBe(FORM_CODE_WORDS.share);
    act(() => main.onPress());
    expect(Share.share).toHaveBeenCalledWith(
      Platform.OS === "ios" ? { url } : { message: url },
    );
  });

  it("lists today's sign-ups on the form, newest first, three then Show all", async () => {
    await draw();
    const shown = text();
    // Ben 11:40, Ava 9:15, Eli 8:00; Fay and Gus wait behind Show all.
    // Cara signed up yesterday, and Dev was added by hand.
    expect(shown).not.toContain("Cara Mendes");
    expect(shown).not.toContain("Dev Patel");
    expect(shown).not.toContain("Fay Ito");
    const order = ["Ben Okafor", "Ava Lindqvist", "Eli Novak"].map((name) =>
      shown.indexOf(name),
    );
    expect(order.every((index) => index > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    await press(WORDS.showAll(5));
    expect(text()).toContain("Gus Lane");
  });

  it("never hides just one behind Show all", async () => {
    state.pipeline = {
      ...state.pipeline,
      data: {
        stages: [],
        candidates: CANDIDATES.filter(({ id }) => id !== "c7"),
      },
    };
    await draw();
    expect(text()).toContain("Fay Ito");
    expect(text()).not.toContain(WORDS.showAll(4));
  });

  it("says when each signed up, and who may already be on the list", async () => {
    await draw();
    expect(text()).toContain("11:40 AM");
    expect(text()).not.toContain("may already be here");
    state.pipeline = {
      ...state.pipeline,
      data: {
        stages: [],
        candidates: CANDIDATES.map((each) =>
          each.id === "c2" ? { ...each, possible_duplicate_id: "c9" } : each,
        ),
      },
    };
    await draw();
    expect(text()).toContain("11:40 AM, may already be here");
  });

  it("gives the code the whole phone, named for the chapter, and back", async () => {
    await draw();
    expect(text()).not.toContain("Theta Delta");
    expect(state.awake).not.toHaveBeenCalled();
    await press(FORM_CODE_WORDS.fullScreen);
    expect(text()).toContain("Theta Delta");
    expect(state.awake).toHaveBeenCalledWith("code", expect.anything());
    await press(CONTROL_WORDS.close);
    expect(text()).not.toContain("Theta Delta");
  });

  it("makes the page to print for the code on show", async () => {
    await draw();
    await press(FORM_CODE_WORDS.print);
    expect(state.print).toHaveBeenCalledWith("l1");
    expect(state.shared).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://files.test/page.pdf",
        name: "Quad_table.pdf",
      }),
      expect.anything(),
    );
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("says so when the page to print didn't come", async () => {
    state.shared.mockResolvedValue(false);
    await draw();
    await press(FORM_CODE_WORDS.print);
    expect(state.toast).toHaveBeenCalledWith({
      line: FORM_CODE_WORDS.printFailed,
    });
  });

  it("opens the prospect from a sign-up", async () => {
    await draw();
    await press(/^Ben Okafor/);
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/prospect?prospect=c2",
    );
  });

  it("says so when nobody signed up today", async () => {
    state.pipeline = {
      ...state.pipeline,
      data: {
        stages: [],
        candidates: [prospect("c3", "Cara Mendes", at(-1, 18, 0))],
      },
    };
    await draw();
    expect(text()).toContain(EMPTY_PLACES.signups.line);
  });

  it("says the form can't load, with a retry", async () => {
    state.settings = {
      data: undefined,
      isError: true,
      error: new Error("boom"),
      isFetching: false,
      refetch: vi.fn(),
    };
    await draw();
    expect(text()).toContain(WORDS.cantLoad);
  });

  it("tells an NPHC chapter sign-up forms aren't offered", async () => {
    state.settings = {
      ...state.settings,
      data: { offered: false, form: null, labels: [] },
    };
    await draw();
    expect(text()).toContain(WORDS.notOffered);
  });

  it("sends a viewer who can't open Recruitment back", async () => {
    state.entry = { ...state.entry, show: false, settled: true };
    vi.mocked(vi.mocked(useRouter)().canGoBack).mockReturnValue(true);
    await draw();
    expect(vi.mocked(useRouter)().back).toHaveBeenCalled();
    expect(codes()).toEqual([]);
    vi.mocked(vi.mocked(useRouter)().canGoBack).mockReturnValue(false);
  });

  it("goes home when there is nothing to go back to", async () => {
    state.entry = { ...state.entry, show: false, settled: true };
    await draw();
    expect(vi.mocked(useRouter)().replace).toHaveBeenCalledWith(
      expect.stringMatching(/^\//),
    );
  });

  it("waits, drawing nothing of the form, until the gate has settled", async () => {
    state.entry = { ...state.entry, show: false, settled: false };
    await draw();
    expect(vi.mocked(useRouter)().back).not.toHaveBeenCalled();
    expect(vi.mocked(useRouter)().replace).not.toHaveBeenCalled();
    expect(codes()).toEqual([]);
  });
});
