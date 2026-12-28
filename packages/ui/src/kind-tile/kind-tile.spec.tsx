import { dot } from "@repo/theme/paper";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, said, styleOnPhone } from "../../testing/parts";
import { kindTileLook } from "./kind-tile.look";
import { KindTile as PhoneTile } from "./kind-tile.phone";
import { kindTileStates } from "./kind-tile.states";
import { KindTile as WebTile } from "./kind-tile.web";

const selectionHaptic = vi.hoisted(() => vi.fn());
vi.mock("../haptics/haptics.phone", () => ({ selectionHaptic }));

describe.each(Object.entries(kindTileStates))("%s", (_, state) => {
  it("looks and reads alike on both, but for a finger's room", () => {
    const web = draw(WebTile, state);
    const phone = draw(PhoneTile, state);
    const { onWeb, onPhone } = drawnAlike(kindTileLook, web, phone, undefined, {
      by: "touch",
    });
    expect(onWeb).toEqual(onPhone);
    expect(said(phone)).toBe(state.name);
    expect(said(web)).toBe(state.name);
    expect(web.findByType("button").props["aria-checked"]).toBe(state.on);
    expect(phone.findByType(Pressable).props.accessibilityState).toEqual({
      checked: state.on,
    });
  });

  it("wears the day's own dot, filled only while it shows", () => {
    const style = styleOnPhone(kindTileLook, draw(PhoneTile, state), "dot");
    expect(style.borderColor).toBe(dot.amber);
    expect(style.backgroundColor).toBe(state.on ? dot.amber : undefined);
  });
});

it("is felt as it is pressed on the phone", () => {
  const onPress = vi.fn();
  draw(PhoneTile, { ...kindTileStates.shown!, onPress })
    .findByType(Pressable)
    .props.onPress();
  expect(onPress).toHaveBeenCalledOnce();
  expect(selectionHaptic).toHaveBeenCalledOnce();
});
