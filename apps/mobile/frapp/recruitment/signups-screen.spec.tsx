import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Recruitment's code at the table on the phone (#6457 step 3G10, #7502;
 * R14Signups), web's `signups.spec.tsx` and `code-card.spec.tsx` as one
 * screen: the codes in a picker, the picked code's QR code and link with
 * Copy and Share, today's sign-ups newest first (each opens the prospect),
 * and the gate (`rush:view` and the module, or back).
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
  qr: [] as string[],
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("react-native-qrcode-svg", () => ({
  default: ({ value }: { value: string }) => {
    state.qr.push(value);
    return null;
  },
}));
vi.mock("@repo/hooks/rush-entry", () => ({
  useRushEntry: () => state.entry,
}));
vi.mock("@repo/hooks/use-interest-form", () => ({
  useInterestFormSettings: () => state.settings,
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
import { STATUS_WORDS, EMPTY_PLACES } from "@repo/validation";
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
const qrLabel = () =>
  tree!.root.find(
    (node) =>
      node.props.accessibilityRole === "image" &&
      typeof node.props.accessibilityLabel === "string" &&
      node.props.accessibilityLabel.startsWith("QR code for"),
  ).props.accessibilityLabel as string;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  state.qr = [];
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
    data: { candidates: CANDIDATES },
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
    const url = `${webAppOrigin()}/f/k3mz8qpt2a?src=quad-table`;
    expect(labels()).toContain(`${WORDS.codes}, quad-table`);
    expect(qrLabel()).toBe(WORDS.qrFor("quad-table"));
    expect(state.qr.at(-1)).toBe(url);
    expect(text()).toContain(url.replace(/^https?:\/\//, ""));
  });

  it("picks another code, and the link with no code, from the picker", async () => {
    await draw();
    await press(`${WORDS.codes}, quad-table`);
    // Each code in the API's order, then the link with no code.
    const options = tree!.root
      .findAll((node) => node.props.accessibilityRole === "radio")
      .map((node) => node.props.accessibilityLabel as string);
    expect(options).toEqual(["quad-table", "fair-booth", WORDS.noCode]);
    await press("fair-booth");
    expect(qrLabel()).toBe(WORDS.qrFor("fair-booth"));
    expect(state.qr.at(-1)).toBe(
      `${webAppOrigin()}/f/k3mz8qpt2a?src=fair-booth`,
    );
    await press(`${WORDS.codes}, fair-booth`);
    await press(WORDS.noCode);
    expect(state.qr.at(-1)).toBe(`${webAppOrigin()}/f/k3mz8qpt2a`);
  });

  it("draws no picker when the form has only the link with no code", async () => {
    state.settings = { ...state.settings, data: { ...FORM, labels: [] } };
    await draw();
    expect(labels().some((label) => label.startsWith(WORDS.codes))).toBe(false);
    expect(qrLabel()).toBe(WORDS.qrFor(WORDS.noCode));
  });

  it("copies the link and shares it", async () => {
    await draw();
    const url = `${webAppOrigin()}/f/k3mz8qpt2a?src=quad-table`;
    await press(WORDS.copyLink);
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(url);
    await press(WORDS.share);
    expect(Share.share).toHaveBeenCalledWith(
      Platform.OS === "ios" ? { url } : { message: url },
    );
  });

  it("lists today's sign-ups on the form, newest first, three then Show all", async () => {
    await draw();
    const shown = text();
    // Ben 11:40, Ava 9:15, Eli 8:00; Fay 7:30 waits behind Show all.
    // Cara signed up yesterday, and Dev was added by hand.
    expect(shown).not.toContain("Cara Mendes");
    expect(shown).not.toContain("Dev Patel");
    expect(shown).not.toContain("Fay Ito");
    const order = ["Ben Okafor", "Ava Lindqvist", "Eli Novak"].map((name) =>
      shown.indexOf(name),
    );
    expect(order.every((index) => index > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    await press(WORDS.showAll(4));
    expect(text()).toContain("Fay Ito");
  });

  it("marks a sign-up who may already be on the list", async () => {
    await draw();
    expect(labels()).not.toContain(STATUS_WORDS.duplicate);
    state.pipeline = {
      ...state.pipeline,
      data: {
        candidates: CANDIDATES.map((each) =>
          each.id === "c2" ? { ...each, possible_duplicate_id: "c9" } : each,
        ),
      },
    };
    await draw();
    expect(
      labels().filter((label) => label === STATUS_WORDS.duplicate),
    ).not.toHaveLength(0);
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
      data: { candidates: [prospect("c3", "Cara Mendes", at(-1, 18, 0))] },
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

  it("tells an NPHC chapter interest forms aren't offered", async () => {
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
    expect(state.qr).toEqual([]);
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
    expect(state.qr).toEqual([]);
  });
});
