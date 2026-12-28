import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HouseView } from "@repo/house-scene/view";
import { CONTROL_WORDS, START_WORDS } from "@repo/validation";
import type { SelectChapterOptions } from "@/lib/auth/select-chapter";

const state = vi.hoisted(() => ({
  chapters: {
    data: undefined as unknown[] | undefined,
    isError: false,
    isFetching: false,
    error: null as unknown,
    refetch: vi.fn(),
  },
  select:
    vi.fn<(id: string, options?: SelectChapterOptions) => Promise<boolean>>(),
  signOut: vi.fn(),
  assign: vi.fn(),
  toast: vi.fn(),
  view: null as HouseView | null,
}));

vi.mock("next/navigation", () => ({ usePathname: () => null }));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useListChapters: () => state.chapters,
}));
vi.mock("@repo/hooks/use-chapter-accent", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterAccent: () => null,
}));
vi.mock("@/lib/auth/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));
vi.mock("../../gate/use-leave-account", () => ({
  useLeaveAccount: () => ({
    leaving: null,
    signOut: state.signOut,
    askToDelete: vi.fn(),
    confirmDialog: null,
  }),
}));
vi.mock("./own-email", () => ({ useOwnEmail: () => "casey@example.com" }));
// The real toasts, each heard as it is raised.
vi.mock("@repo/ui/web/toast", async (importOriginal) => {
  const real = await importOriginal<typeof import("@repo/ui/web/toast")>();
  return {
    ...real,
    errorToast: (message: Parameters<typeof real.errorToast>[0]) => {
      state.toast(message);
      return real.errorToast(message);
    },
  };
});
vi.mock("../../house/house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: (view: HouseView) => {
    state.view = view;
    return { arrived: true, hurry: () => undefined };
  },
  useHouseStage: () => "up",
}));

const { ChaptersPage } = await import("./chapters-page");
const { dismissToast } = await import("@repo/ui/web/toast");
const { Window } = await import("../../ui/window");

const member = (id: string, name: string, university: string) => ({
  chapter_id: id,
  chapter: { id, name, university, accent_color: "#9d2235" },
});
const KTG = "Kappa Tau Gamma, Cyprus-Rhodes University";
const OCD = "Omega Chi Delta, Westfield University";
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));

/**
 * Which chapter to open, for an account in several with none chosen (#6562).
 * What opening one answers is `use-your-chapters.spec.ts`'s.
 */
describe("your chapters, on the web", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("location", {
      ...window.location,
      assign: state.assign,
    });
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
    cleanup();
    dismissToast();
    vi.unstubAllGlobals();
  });

  it("lists them, each with its letters and its school, at Frapp's house", () => {
    render(<ChaptersPage />);
    expect(
      screen.getByRole("heading", { name: START_WORDS.chaptersTitle }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: KTG })).toHaveTextContent("KT");
    expect(screen.getByRole("button", { name: OCD })).toHaveTextContent("OC");
    expect(state.view).toMatchObject({ place: "street", letters: null });
  });

  it("puts the one pressed on the street while it opens, then opens its door", async () => {
    let answer: (opened: boolean) => void = () => undefined;
    state.select.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    render(<ChaptersPage />);
    await press(OCD);
    expect(state.select).toHaveBeenCalledWith("ocd", expect.anything());
    expect(state.view).toMatchObject({ place: "street", letters: "OC" });
    // The first press is the one that counts.
    await press(KTG);
    expect(state.select).toHaveBeenCalledTimes(1);
    await act(async () => answer(true));
    expect(state.view).toMatchObject({ place: "through", letters: "OC" });
  });

  it("reads them again when one refuses them, and still says so in the one left", async () => {
    state.select.mockImplementation(async (_id, options) => {
      options?.onRefused?.();
      return false;
    });
    const { rerender } = render(<ChaptersPage />);
    await press(KTG);
    const line = START_WORDS.chapterRefused;
    expect(await screen.findByText(line)).toBeInTheDocument();
    expect(screen.queryByText(START_WORDS.tryAgain)).toBeNull();
    expect(state.chapters.refetch).toHaveBeenCalledTimes(1);
    expect(state.view).toMatchObject({ place: "street", letters: null });
    // The gate opens the only one left by itself (`AppGate`).
    rerender(<Window key="app">The app</Window>);
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(state.toast).toHaveBeenCalledTimes(1);
    // Closed, it doesn't come back with the page.
    await press(CONTROL_WORDS.dismiss);
    rerender(<ChaptersPage />);
    expect(screen.queryByText(line)).toBeNull();
  });

  it("says that one couldn't be opened, and tries it again", async () => {
    state.select.mockResolvedValueOnce(false);
    render(<ChaptersPage />);
    await press(KTG);
    await waitFor(() => expect(state.toast).toHaveBeenCalledTimes(1));
    const [message] = state.toast.mock.calls[0]!;
    expect(message.line).toBe(START_WORDS.chapterFailed);
    await act(async () => message.retry());
    expect(state.select).toHaveBeenCalledTimes(2);
  });

  it("signs out from the corner", async () => {
    render(<ChaptersPage />);
    await press(START_WORDS.menu);
    await userEvent.click(
      await screen.findByRole("menuitem", {
        name: new RegExp(START_WORDS.signOut),
      }),
    );
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it("joins another, or starts one, outside the app", async () => {
    render(<ChaptersPage />);
    await press(START_WORDS.joinAnother);
    expect(state.assign).toHaveBeenCalledExactlyOnceWith("/join");
  });

  it("offers to look again when they can't be read, and says nothing of none", async () => {
    Object.assign(state.chapters, { data: undefined, isError: true });
    render(<ChaptersPage />);
    expect(
      screen.queryByRole("button", { name: START_WORDS.joinAnother }),
    ).toBeNull();
    await press(START_WORDS.tryAgain);
    expect(state.chapters.refetch).toHaveBeenCalledTimes(1);
  });
});
