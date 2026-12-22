import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AwayCardModel, AwayLine } from "@repo/hooks";
import { AWAY_CARD_WORDS, CHANNELS_HOME_WORDS } from "@repo/validation";

/**
 * "While you were away" as the phone draws it (#8298). What it shows and
 * when is `useAwayCard`'s, tested in `packages/hooks`.
 */
const data = vi.hoisted(() => ({
  stretch: { at: 1 } as { at: number } | null,
  card: null as AwayCardModel | null,
  asked: vi.fn(),
  previewing: null as unknown,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("expo-router", () => ({ useIsFocused: () => true }));
vi.mock("@/lib/chat/away-host", () => ({ awayHost: {} }));
vi.mock("@/lib/role-preview-store", () => ({
  useRolePreview: () => data.previewing,
}));
vi.mock("@/lib/tenant-kind", () => ({ useIsCouncil: () => false }));
vi.mock("@/lib/use-latest-track", () => ({ useLatestTrack: () => vi.fn() }));
vi.mock("../ask/report-answer-sheet", () => ({
  ReportAnswerSheet: () => null,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "me",
  useActiveChapterId: () => "chapter-1",
  useAwayStretch: () => ({ stretch: data.stretch }),
  useAwayCard: (input: unknown) => {
    data.asked(input);
    return data.card;
  },
}));

import { ReportAnswerSheet } from "../ask/report-answer-sheet";
import { LongPress, type MenuEntry } from "../ui/menu";
import { AwayCard } from "./away-card";

const line = (id: string, over: Partial<AwayLine> = {}): AwayLine => ({
  key: id,
  kind: "date",
  text: `About ${id}`,
  from: "social · Jordan Park",
  channelId: "c-social",
  messageId: id,
  threadRootId: null,
  ...over,
});

const opened = vi.fn();
const reported = vi.fn();
const close = vi.fn();
function shows(value: AwayCardModel["shows"]) {
  data.card = {
    since: "since yesterday 9:40 PM",
    shows: value,
    close,
    opened,
    reported,
  };
}

let renderer: ReactTestRenderer | null = null;
const paths: string[] = [];
function draw(): ReactTestRenderer {
  act(() => {
    renderer = create(<AwayCard onOpenPath={(path) => paths.push(path)} />);
  });
  return renderer!;
}
const said = (tree: ReactTestRenderer) => JSON.stringify(tree.toJSON());
const entries = (tree: ReactTestRenderer, index = 0) =>
  tree.root.findAllByType(LongPress)[index]!.props.entries as (MenuEntry &
    object)[];
const choose = (tree: ReactTestRenderer, label: string) => {
  const entry = entries(tree).find(
    (each) => "label" in each && each.label === label,
  ) as { onSelect: () => void };
  act(() => entry.onSelect());
};

beforeEach(() => {
  data.stretch = { at: 1 };
  data.card = null;
  data.previewing = null;
  paths.length = 0;
  vi.clearAllMocks();
});
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

describe("While you were away on the phone", () => {
  it("draws nothing with no time away, and reads nothing for it", () => {
    data.stretch = null;
    expect(draw().toJSON()).toBeNull();
    expect(data.asked).not.toHaveBeenCalled();
  });

  it("holds its place while the summary is made, and says so once", () => {
    shows({ kind: "loading" });
    const tree = draw();
    expect(
      tree.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityLabel === AWAY_CARD_WORDS.loading,
      ),
    ).toHaveLength(1);
    expect(said(tree)).toContain("since yesterday 9:40 PM");
  });

  it("shows three lines, and the rest behind Show 2 more", () => {
    shows({
      kind: "lines",
      lines: ["a", "b", "c", "d", "e"].map((id) => line(id)),
      report: null,
    });
    const tree = draw();
    expect(tree.root.findAllByType(LongPress)).toHaveLength(3);
    const more = tree.root.find(
      (node) =>
        typeof node.props.onPress === "function" &&
        node.props.accessibilityLabel === CHANNELS_HOME_WORDS.showMore(2),
    );
    act(() => more.props.onPress());
    expect(tree.root.findAllByType(LongPress)).toHaveLength(5);
    expect(said(tree)).toContain(CHANNELS_HOME_WORDS.showLess);
  });

  it("opens a line's message, or its thread, and tells the card", () => {
    const threaded = line("b", { threadRootId: "root" });
    shows({ kind: "lines", lines: [line("a"), threaded], report: null });
    const tree = draw();
    const rows = tree.root.findAllByType(LongPress);
    act(() => rows[0]!.props.onPress());
    act(() => rows[1]!.props.onPress());
    expect(paths[0]).toContain("message=a");
    expect(paths[1]).toContain("thread=root");
    expect(opened).toHaveBeenLastCalledWith(threaded);
  });

  it("reports the summary under its own subject, open past the card", () => {
    shows({
      kind: "lines",
      lines: [line("a")],
      report: { summaryId: "s1", receipt: "sealed" },
    });
    const tree = draw();
    choose(tree, AWAY_CARD_WORDS.report);
    // Everything was read elsewhere while the report was being written.
    data.stretch = null;
    act(() =>
      tree.update(<AwayCard onOpenPath={(path) => paths.push(path)} />),
    );
    const sheet = tree.root.findByType(ReportAnswerSheet);
    expect(sheet.props).toMatchObject({
      subject: "chat_summary",
      askId: "s1",
      receipt: "sealed",
    });
    act(() => sheet.props.onReported());
    expect(reported).toHaveBeenCalled();
    act(() => sheet.props.onClose());
    expect(tree.root.findAllByType(ReportAnswerSheet)).toHaveLength(0);
  });

  it("offers no report once one is sent", () => {
    shows({ kind: "lines", lines: [line("a")], report: null });
    expect(entries(draw())).toHaveLength(1);
  });

  it("lists channels by their last message without a summary", () => {
    shows({
      kind: "plain",
      rows: [
        {
          channelId: "c-exec",
          name: "exec",
          kind: "mention",
          mentions: 2,
          unread: 3,
          preview: "Jordan: Is the budget final?",
        },
      ],
    });
    const tree = draw();
    expect(said(tree)).toContain("Jordan: Is the budget final?");
    const row = tree.root.find(
      (node) =>
        typeof node.props.onOpen === "function" && node.props.title === "exec",
    );
    act(() => row.props.onOpen());
    expect(paths[0]).toContain("c-exec");
  });

  it("asks for no summary while viewing the chapter as a role", () => {
    data.previewing = { role: "member" };
    shows({ kind: "loading" });
    draw();
    expect(data.asked).toHaveBeenCalledWith(
      expect.objectContaining({ ai: { council: false, off: true } }),
    );
  });
});
