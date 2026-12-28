import { size } from "@repo/theme/phone";
import { GIF_PICKER_WORDS } from "@repo/validation";
import { Pressable, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  styleOnPhone,
} from "../../testing/parts";
import { gifGridLook } from "./gif-grid.look";
import { type GifChoice, gifTileWidth } from "./gif-grid.model";
import * as onPhone from "./gif-grid.phone";
import { gifGridStates } from "./gif-grid.states";
import * as onWeb from "./gif-grid.web";

vi.mock("../gif-still/gif-still.web", () => ({
  GifStill: "gif-still",
  useGifHover: () => ({ playing: false, on: {}, toggle: vi.fn() }),
}));

type State = (typeof gifGridStates)[string];
const onPick = vi.fn<(gif: GifChoice) => void>();
const onStar = vi.fn<(gif: GifChoice) => void>();
const propsOf = ({ gifs, starred, waiting }: State, autoplay = true) => ({
  gifs,
  waiting,
  autoplay,
  isStarred: (id: string) => starred.includes(id),
  onStar,
  onPick,
});
const width = gifTileWidth(size.popover);
const phone = (state: State, autoplay?: boolean) =>
  draw(onPhone.GifGrid<GifChoice>, { ...propsOf(state, autoplay), width });
const web = (state: State, autoplay?: boolean) =>
  draw(onWeb.GifGrid<GifChoice>, propsOf(state, autoplay));
const ONE_KEPT = gifGridStates["a search, with one kept"]!;

describe.each(Object.entries(gifGridStates))("%s", (_, state) => {
  it("is one look on both, but for the stars web offers", () => {
    const { onWeb: drawn, onPhone: held } = drawnAlike(
      gifGridLook,
      web(state),
      phone(state),
    );
    // How tall a tile is follows how wide one is, which each side says.
    const bare = (parts: typeof drawn) =>
      parts
        .filter(([part]) => part !== "star")
        .map(([part, style]) => [part, { ...(style as object), height: 0 }]);
    expect(bare(drawn)).toEqual(bare(held));
    const stars = drawn.filter(([part]) => part === "star");
    expect(stars).toHaveLength(state.gifs.length);
  });

  it("shows a star on the phone only on one that is kept", () => {
    const parts = partsOnPhone(gifGridLook, phone(state));
    expect(parts.filter((part) => part === "star")).toHaveLength(
      state.starred.length,
    );
  });

  it("is a finger tall or more", () => {
    for (const tile of phone(state).findAllByType(Pressable)) {
      const { height } = tile.props
        .style({ pressed: false })
        .flat()
        .reduce(Object.assign, {});
      expect(height).toBeGreaterThanOrEqual(size.touch);
    }
  });
});

describe("a GIF", () => {
  it("is sent by a press on both", () => {
    const [first] = phone(ONE_KEPT).findAllByType(Pressable);
    act(() => first!.props.onPress());
    expect(onPick).toHaveBeenLastCalledWith(ONE_KEPT.gifs[0]);
    const tile = web(ONE_KEPT).findByProps({
      "aria-label": GIF_PICKER_WORDS.send("Dance"),
    });
    act(() => tile.props.onClick());
    expect(onPick).toHaveBeenLastCalledWith(ONE_KEPT.gifs[1]);
  });

  it("is kept by its star on web, and by a press and hold on the phone", () => {
    const stars = web(ONE_KEPT).findAll(
      ({ type, props }) => type === "button" && "aria-pressed" in props,
    );
    expect(stars.filter(({ props }) => props["aria-pressed"])).toHaveLength(1);
    act(() => stars[0]!.props.onClick());
    expect(onStar).toHaveBeenCalledTimes(1);
    const [first] = phone(ONE_KEPT).findAllByType(Pressable);
    act(() => first!.props.onLongPress());
    expect(onStar).toHaveBeenLastCalledWith(ONE_KEPT.gifs[0]);
  });

  it("gives under a press on both", () => {
    const tile = web(ONE_KEPT).findByProps({
      "aria-label": GIF_PICKER_WORDS.send("Dance"),
    });
    expect(tile.props.className).toContain("ui-gif-grid-tile--press-tile");
    const [first] = phone(ONE_KEPT).findAllByType(Pressable);
    const at = (pressed: boolean) =>
      StyleSheet.flatten(first!.props.style({ pressed })).opacity ?? 1;
    expect(at(true)).toBeLessThan(at(false));
  });

  it("holds its first frame with Play GIFs automatically off", () => {
    const stills = (autoplay: boolean) =>
      web(ONE_KEPT, autoplay).findAll(
        ({ type }) => (type as unknown) === "gif-still",
      ).length;
    expect([stills(true), stills(false)]).toEqual([0, ONE_KEPT.gifs.length]);
    const plays = phone(ONE_KEPT, false)
      .findAll(({ type }) => (type as unknown) === "ExpoImage")
      .map(({ props }) => props.autoplay);
    expect(plays).toEqual(ONE_KEPT.gifs.map(() => false));
  });
});

describe("while they load", () => {
  it("holds their places in one look", () => {
    const drawn = drawnAlike(
      gifGridLook,
      draw(onWeb.GifPlaces, {}),
      draw(onPhone.GifPlaces, {}),
    );
    expect(drawn.onWeb).toEqual(drawn.onPhone);
    const tile = styleOnPhone(gifGridLook, draw(onPhone.GifPlaces, {}), "tile");
    expect(tile.height).toBe(size.photo);
  });
});
