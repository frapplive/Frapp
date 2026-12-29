import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AskMarker } from "@repo/chat-core/ask-markdown";
import type { AskSource } from "@repo/validation";

vi.mock("@repo/hooks", async () => ({
  useChapterAccent: () => null,
  // The one rule for where minutes open (3B12), real.
  minutesOpening: (await import("@repo/hooks/resources-minutes"))
    .minutesOpening,
}));

import { Text } from "react-native";
import { drawnText, screenText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import {
  SHELL_PATHS,
  PLACE_PATHS,
  channelPath,
  threadPath,
} from "../shell/places";
import { AskMarkdown, AskPreviewMarkdown } from "./ask-markdown";
import {
  AskOpenersProvider,
  AskSourceOpened,
  AskSourceOwner,
} from "./ask-sources";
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
        sources={[]}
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
        sources={[]}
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
        text="Ask in #officers or #exec."
        citations={[]}
        entities={[
          { type: "channel", id: "c1", name: "officers" },
          { type: "channel", id: "c2", name: "exec" },
        ]}
        sources={[]}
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

  it("opens a channel at the message cited from it, and counts the press", () => {
    const text = "You asked in #officers. Nobody has answered.";
    const said = source({
      type: "message",
      channel_id: "c1",
      message_id: "m1",
    });
    const openSource = vi.fn();
    const openChannel = vi.fn();
    const opened = vi.fn();
    draw(
      <AskOpenersProvider value={{ openSource, openingKey: null, openChannel }}>
        <AskSourceOwner value="turn">
          <AskSourceOpened value={opened}>
            <AskMarkdown
              text={text}
              citations={[
                { source: 0, at: text.indexOf(" Nobody"), quote: "" },
              ]}
              entities={[{ type: "channel", id: "c1", name: "officers" }]}
              sources={[said]}
              marker={marker}
              canOpenChannel={() => true}
              onOpenChannel={openChannel}
            />
          </AskSourceOpened>
        </AskSourceOwner>
      </AskOpenersProvider>,
    );
    const [link] = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "link",
    );
    act(() => link!.props.onPress());
    expect(openSource).toHaveBeenCalledWith("turn", said);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(openChannel).not.toHaveBeenCalled();
  });

  it("holds an unclosed bold back while it streams", () => {
    draw(<AskPreviewMarkdown text="Formal **moved" />);
    expect(screenText(tree!)).not.toContain("**");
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
    // A reply opens in its thread, because the channel never lists it.
    expect(
      askSourcePath(
        source({
          type: "message",
          channel_id: "c1",
          message_id: "m2",
          thread_root_id: "m1",
        }),
      ),
    ).toBe(threadPath("c1", "m1", "m2"));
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
