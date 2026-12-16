import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Your school's chapters on the phone's no-chapter page (#7767): the
 * chapters already on Frapp at the person's school, each opening Paste a
 * link. Chapters and people are made up.
 */
const state = vi.hoisted(() => ({
  schoolChapters: {
    data: [] as unknown[] | undefined,
    isError: false,
  },
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useMySchoolChapters: () => state.schoolChapters,
    useChapterAccent: () => null,
    useCurrentUser: () => ({
      data: { display_name: "Jordan Reyes" },
      isPending: false,
    }),
    useListChapters: () => ({ data: [], isPending: false, isError: false }),
    usePendingInvites: () => ({ data: [], isPending: false, isError: false }),
    useDeleteAccount: () => ({ mutateAsync: vi.fn(), isPending: false }),
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    status: "authenticated",
    userId: "u-jordan",
    signOut: vi.fn(),
  }),
}));

import { JOIN_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../../ui/provider";
import { NoChapter } from "./no-chapter";
import { SchoolChapters } from "./school-chapters";

const WESTBROOK = {
  id: "ch-west",
  name: "Westbrook",
  org_letters: null,
  member_count: 38,
};
const ROW_LABEL = `Westbrook, ${JOIN_WORDS.schoolChapterLine(38)}. ${JOIN_WORDS.askForInvite}`;

describe("the phone's school chapters", () => {
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);

  beforeEach(() => {
    state.schoolChapters = { data: [WESTBROOK], isError: false };
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = (node: React.ReactNode) => {
    act(() => {
      tree = create(<FrappUi>{node}</FrappUi>);
    });
    return screenText(tree!);
  };

  it("lists each chapter with its member count, over the ask", () => {
    const words = draw(<SchoolChapters onAsk={vi.fn()} />);
    expect(words).toContain("Westbrook");
    expect(words).toContain(JOIN_WORDS.schoolChapterLine(38));
    expect(words).toContain(JOIN_WORDS.askForInvite);
  });

  it("a row asks for an invite", async () => {
    const onAsk = vi.fn();
    draw(<SchoolChapters onAsk={onAsk} />);
    await press.press(ROW_LABEL);
    expect(onAsk).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["finds none", { data: [], isError: false }],
    ["is still loading", { data: undefined, isError: false }],
    ["fails", { data: undefined, isError: true }],
  ])("draws nothing when the read %s", (_, read) => {
    state.schoolChapters = read;
    draw(<SchoolChapters onAsk={vi.fn()} />);
    expect(screenText(tree!)).not.toContain(JOIN_WORDS.askForInvite);
    expect(screenText(tree!)).not.toContain("Westbrook");
  });

  it("draws nothing when turned off", () => {
    expect(
      draw(<SchoolChapters enabled={false} onAsk={vi.fn()} />),
    ).not.toContain("Westbrook");
  });

  it("on the no-chapter page, sits before Paste a link and a row opens the paste field", async () => {
    const words = draw(<NoChapter />);
    expect(words.indexOf("Westbrook")).toBeLessThan(
      words.indexOf(JOIN_WORDS.pasteLink),
    );
    expect(words.indexOf("Westbrook")).toBeGreaterThanOrEqual(0);

    await press.press(ROW_LABEL);

    const after = screenText(tree!);
    expect(after).toContain(JOIN_WORDS.pasteOpen);
    expect(after).not.toContain(JOIN_WORDS.pasteLink);
  });
});
