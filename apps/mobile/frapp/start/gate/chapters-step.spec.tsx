import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

const said = vi.hoisted(() => ({ toast: vi.fn() }));
const state = vi.hoisted(() => ({
  status: "authenticated" as string,
  chapters: {
    data: undefined as unknown[] | undefined,
    isError: false,
    isFetching: false,
    error: null as unknown,
    refetch: vi.fn(),
  },
  select:
    vi.fn<
      (id: string, options?: { onRefused?: () => void }) => Promise<boolean>
    >(),
  signOut: vi.fn(async () => undefined),
  house: { place: "" } as Record<string, unknown>,
  /** Whether the drawing has got where it was told to. */
  arrived: true,
}));

vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useListChapters: () => state.chapters,
}));
vi.mock("@repo/hooks/use-chapter-accent", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterAccent: () => null,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDeleteAccount: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("../../house/house", () => ({
  useHouse: (view: Record<string, unknown>) => {
    state.house = view;
    return {
      arrived: view.place === "street" || state.arrived,
      hurry: () => undefined,
    };
  },
}));
vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: state.status,
    email: "casey@example.com",
    signOut: state.signOut,
  }),
}));
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));

import { START_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { HOME_PATH } from "../../shell/places";
import { timing } from "../../theme";
import { MoreMenu } from "../../ui/menu";
import { FrappUi } from "../../ui/provider";
import { ChaptersStep } from "./chapters-step";

const member = (id: string, name: string, university: string) => ({
  chapter_id: id,
  chapter: { id, name, university, accent_color: "#9d2235" },
});

const KTG = "Kappa Tau Gamma, Cyprus-Rhodes University";
const OCD = "Omega Chi Delta, Westfield University";

/**
 * Which chapter to open, for an account in several with none chosen (#6562).
 * What opening one answers is `use-your-chapters.spec.ts`'s.
 */
describe("your chapters", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);

  const open = () => {
    act(() => {
      tree = create(
        <FrappUi>
          <ChaptersStep />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    state.status = "authenticated";
    state.arrived = true;
    state.select.mockReset().mockResolvedValue(true);
    Object.assign(state.chapters, {
      data: [
        member("ktg", "Kappa Tau Gamma", "Cyprus-Rhodes University"),
        member("ocd", "Omega Chi Delta", "Westfield University"),
      ],
      isError: false,
    });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  it("lists them, each with its letters and its school, over Frapp's house", () => {
    const words = open();
    for (const part of ["Kappa Tau Gamma", "Westfield University", "OC"]) {
      expect(words).toContain(part);
    }
    expect(state.house).toMatchObject({ place: "street", letters: null });
  });

  it("opens the one pressed through its own door, then the app", async () => {
    state.arrived = false;
    open();
    await press(OCD);
    expect(state.select).toHaveBeenCalledWith("ocd", expect.anything());
    expect(state.house).toMatchObject({ place: "through", letters: "OC" });
    expect(router.replace).not.toHaveBeenCalled();
    state.arrived = true;
    act(() =>
      tree!.update(
        <FrappUi>
          <ChaptersStep />
        </FrappUi>,
      ),
    );
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
  });

  it("never keeps the app behind a picture of its door", async () => {
    state.arrived = false;
    open();
    await press(KTG);
    act(() => void vi.advanceTimersByTime(timing.doorOpens));
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
  });

  it("stays, and reads them again, when one refuses them", async () => {
    state.select.mockImplementation(async (_id, options) => {
      options?.onRefused?.();
      return false;
    });
    open();
    await press(KTG);
    expect(router.replace).not.toHaveBeenCalled();
    expect(state.chapters.refetch).toHaveBeenCalledTimes(1);
    expect(said.toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        tone: "error",
        line: START_WORDS.chapterRefused,
      }),
    );
  });

  it("says that one couldn't be opened, and tries it again", async () => {
    state.select.mockResolvedValueOnce(false);
    open();
    await press(KTG);
    const [message] = said.toast.mock.calls[0]!;
    expect(message.line).toBe(START_WORDS.chapterFailed);
    expect(state.house).toMatchObject({ place: "street", letters: null });
    await act(async () => message.retry());
    expect(state.select).toHaveBeenCalledTimes(2);
  });

  it("signs out, even while one is still opening", async () => {
    state.select.mockReturnValue(new Promise(() => undefined));
    open();
    await press(KTG);
    const [out] = tree!.root.findByType(MoreMenu).props.entries;
    expect(out).toMatchObject({ label: START_WORDS.signOut, disabled: false });
    await act(async () => out.onSelect());
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it("joins another, or starts one", async () => {
    open();
    await press(START_WORDS.joinAnother);
    expect(router.push).toHaveBeenCalledWith("/join");
  });

  it("offers to look again when they can't be read, and says nothing of none", async () => {
    Object.assign(state.chapters, { data: undefined, isError: true });
    open();
    expect(find(START_WORDS.joinAnother)).toHaveLength(0);
    await press(START_WORDS.tryAgain);
    expect(state.chapters.refetch).toHaveBeenCalledTimes(1);
  });

  it("is no place for someone signed out", () => {
    state.status = "unauthenticated";
    open();
    const [redirect] = tree!.root.findAll(
      (node) => (node.type as unknown) === "Redirect",
    );
    expect(redirect!.props.href).toBe("/sign-in");
    expect(screenText(tree!)).toBe("");
  });
});
