import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AskMarker } from "@repo/chat-core/ask-markdown";
import type { AskSource, AskWorkStep } from "@repo/validation";

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("@repo/hooks", async () => ({
  useChapterAccent: () => null,
  // The one rule for where minutes open (3B12), real.
  minutesOpening: (await import("@repo/hooks/resources-minutes"))
    .minutesOpening,
}));

import { Text } from "react-native";
import { drawnText, screenText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import { SHELL_PATHS, PLACE_PATHS, channelPath } from "../shell/places";
import { AskMarkdown, AskPreviewMarkdown } from "./ask-markdown";
import { AskSteps } from "./ask-steps";
import { askSourcePath } from "./source-path";

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

function draw(node: React.ReactNode) {
  act(() => {
    tree = create(<FrappUi>{node}</FrappUi>);
  });
  return tree!;
}

const labelled = (label: string | RegExp) =>
  tree!.root.findAll(
    (node) =>
      typeof node.type === "string" &&
      typeof node.props.accessibilityLabel === "string" &&
      (typeof label === "string"
        ? node.props.accessibilityLabel === label
        : label.test(node.props.accessibilityLabel)),
  );

const marker = (placed: AskMarker) => (
  <Text testID="marker">{placed.source + 1}</Text>
);

/** An answer's words on the phone, with its markers and names (3E5). */
describe("AskMarkdown on the phone", () => {
  it("draws bold and a marker where the server placed it, as one line of words", () => {
    draw(
      <AskMarkdown
        text="Formal is **April 11**."
        citations={[{ source: 0, at: 23, quote: "" }]}
        entities={[]}
        marker={marker}
      />,
    );
    expect(screenText(tree!)).toContain("April 11");
    expect(tree!.root.findAllByProps({ testID: "marker" })).toHaveLength(1);
  });

  it("draws a list as rows, each item's markers at its end, one per source (Paul, 2026-12-15)", () => {
    const first = "- **Roof:** leaks in two rooms. Quote due Friday.";
    const second = "- **Boiler:** needs a part.";
    const text = `Open problems:\n\n${first}\n${second}`;
    const at = (line: string, words: string) =>
      text.indexOf(line) + line.indexOf(words) + words.length;
    draw(
      <AskMarkdown
        text={text}
        citations={[
          { source: 0, at: at(first, "rooms."), quote: "" },
          { source: 1, at: at(first, "Friday."), quote: "" },
          { source: 0, at: at(first, "Friday."), quote: "" },
          { source: 2, at: at(second, "part."), quote: "" },
        ]}
        entities={[]}
        marker={marker}
      />,
    );
    const [list] = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "list",
    );
    expect(list).toBeDefined();
    // Each block is its own `Text`: the lead line, then one row per item.
    const texts = tree!.root.findAllByType(Text).map((node) => drawnText(node));
    expect(texts).toContain("Open problems:");
    expect(texts).toContain("Roof: leaks in two rooms. Quote due Friday.12");
    expect(texts).toContain("Boiler: needs a part.3");
    expect(tree!.root.findAllByProps({ testID: "marker" })).toHaveLength(3);
  });

  it("links a channel it names only when the reader can open it", () => {
    const open = vi.fn();
    draw(
      <AskMarkdown
        text="Ask in #cabinet or #exec."
        citations={[]}
        entities={[
          { type: "channel", id: "c1", name: "cabinet" },
          { type: "channel", id: "c2", name: "exec" },
        ]}
        marker={marker}
        canOpenChannel={(id) => id === "c1"}
        onOpenChannel={open}
      />,
    );
    const links = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "link",
    );
    expect(links).toHaveLength(1);
    act(() => links[0]!.props.onPress());
    expect(open).toHaveBeenCalledWith("c1");
  });

  it("holds an unclosed bold back while it streams", () => {
    draw(<AskPreviewMarkdown text="Formal **moved" />);
    expect(screenText(tree!)).not.toContain("**");
  });
});

const read = (fields: Partial<AskWorkStep>): AskWorkStep => ({
  key: "call:1",
  kind: "minutes",
  label: "Reading minutes",
  state: "done",
  found: 2,
  names: ["Chapter", "Cabinet"],
  ...fields,
});

/** The line above an answer (R6AskSteps3), as web's. */
describe("AskSteps on the phone", () => {
  it("says Thinking while Frapp works, and nothing for a turn not sent yet", () => {
    draw(
      <AskSteps turn={{ phase: "working", step: "search", answer: null }} />,
    );
    expect(screenText(tree!)).toContain("Thinking");
    act(() =>
      tree!.update(
        <FrappUi>
          <AskSteps turn={{ phase: "working", step: null, answer: null }} />
        </FrappUi>,
      ),
    );
    expect(screenText(tree!)).toBe("");
  });

  it("says how long it thought, and its caret opens and closes what it read", () => {
    draw(
      <AskSteps
        turn={{
          phase: "done",
          thoughtMs: 12_000,
          answer: { status: "answered" },
          steps: [read({})],
        }}
      />,
    );
    const caret = labelled("Thought for 12 seconds. Show what it read")[0]!;
    expect(labelled(/^Read 2 meetings. minutes$/)).toHaveLength(0);
    act(() => caret.props.onPress());
    expect(labelled(/^Read 2 meetings. minutes$/)).toHaveLength(1);
  });
});

const source = (target: AskSource["target"]): AskSource =>
  ({
    id: "s1",
    kind: "x",
    title: "t",
    detail: null,
    date: null,
    target,
  }) as AskSource;

/** Where a source opens, or null for one with no page (dues). */
describe("askSourcePath", () => {
  it("opens a message in its conversation, at the message", () => {
    expect(
      askSourcePath(
        source({ type: "message", channel_id: "c1", message_id: "m1" }),
      ),
    ).toBe(channelPath("c1", "m1"));
  });

  it("opens each page's place, and minutes not placed yet on their own screen", () => {
    expect(askSourcePath(source({ type: "page", page: "members" }))).toBe(
      PLACE_PATHS.directory,
    );
    expect(askSourcePath(source({ type: "page", page: "tasks" }))).toBe(
      SHELL_PATHS.tasks,
    );
    expect(askSourcePath(source({ type: "page", page: "points" }))).toBe(
      "/profile?open=points",
    );
    expect(askSourcePath(source({ type: "page", page: "standings" }))).toBe(
      PLACE_PATHS.directory,
    );
    expect(askSourcePath(source({ type: "page", page: "dues" }))).toBeNull();
    // Minutes not placed yet (their list on its way, or failed): their own
    // screen, which reads them and hands them on.
    expect(askSourcePath(source({ type: "meeting", meeting_id: "m1" }))).toBe(
      "/meeting?id=m1",
    );
  });

  it("opens minutes on their meeting's screen, or a draft in the editor (3B12)", () => {
    const meeting = source({ type: "meeting", meeting_id: "m1" });
    const minutes = (event_id: string | null, status: "draft" | "posted") =>
      new Map([["m1", { event_id, status }]]);
    expect(askSourcePath(meeting, minutes("e1", "posted"))).toBe(
      "/event?id=e1",
    );
    expect(askSourcePath(meeting, minutes("e1", "draft"))).toBe(
      "/minutes?id=m1",
    );
    // No event: their own screen (#7809).
    expect(askSourcePath(meeting, minutes(null, "posted"))).toBe(
      "/meeting?id=m1",
    );
  });
});
