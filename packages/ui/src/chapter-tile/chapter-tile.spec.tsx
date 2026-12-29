import { plateOf } from "@repo/theme/paper";
import { Pressable, View } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { chapterTileLook } from "./chapter-tile.look";
import { chapterTileDrawn } from "./chapter-tile.model";
import {
  ChapterTile as PhoneTile,
  ChapterTiles as PhoneTiles,
} from "./chapter-tile.phone";
import { chapterTileStates } from "./chapter-tile.states";
import { ChapterTile as WebTile } from "./chapter-tile.web";

describe.each(Object.entries(chapterTileStates))("%s", (_, state) => {
  it("draws the same parts and words on both, and opens where it can", () => {
    const onOpen = state.track ? vi.fn() : undefined;
    const web = draw(WebTile, { ...state, onOpen });
    const phone = draw(PhoneTile, { ...state, onOpen });
    expect(partsOnPhone(chapterTileLook, phone)).toEqual(
      partsOnWeb(chapterTileLook, web),
    );
    expect(words(phone)).toEqual(words(web));
    const { spoken } = chapterTileDrawn(state);
    expect(web.findAllByProps({ "aria-label": spoken })).not.toHaveLength(0);
    expect(
      phone.findAllByProps({ accessibilityLabel: spoken }),
    ).not.toHaveLength(0);
    const buttons = web.findAllByType("button");
    const presses = phone.findAllByType(Pressable);
    expect([buttons.length, presses.length]).toEqual(onOpen ? [1, 1] : [0, 0]);
    if (!onOpen) return;
    act(() => {
      buttons[0]!.props.onClick();
      presses[0]!.props.onPress();
    });
    expect(onOpen).toHaveBeenCalledTimes(2);
  });
});

it("lights its top once enough have come, and fills a line until then", () => {
  const { stub } = plateOf("#7a55c7");
  const drawn = (name: string) => {
    const web = draw(WebTile, chapterTileStates[name]!);
    const lit = web.findAll(
      ({ props }) => props.style?.backgroundColor === stub,
    );
    return { parts: partsOnWeb(chapterTileLook, web), lit };
  };
  const some = drawn("some of what was asked");
  expect(some.parts).toContain("track");
  expect(some.parts).not.toContain("done");
  expect(some.lit[0]!.props.style.width).toBe("67%");
  const enough = drawn("enough");
  expect(enough.parts).toContain("done");
  expect(enough.parts).not.toContain("track");
  const unasked = drawn("nothing was asked");
  expect(unasked.parts).not.toContain("track");
  expect(unasked.parts).not.toContain("done");
});

it("lays tiles three to a line on the phone, the last line as wide as the rest", () => {
  const tiles = draw(PhoneTiles, {
    children: ["a", "b", "c", "d"].map((key) => (
      <View key={key} testID={key} />
    )),
  });
  const lines = tiles.findAll(
    ({ type, props }) => type === View && props.testID === undefined,
  );
  // The whole, two lines, and three places in each.
  expect(lines).toHaveLength(1 + 2 + 6);
});
