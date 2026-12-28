import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, partsOnPhone, said } from "../../testing/parts";
import { PhotoFade as PhoneFade } from "../photo-fade/photo-fade.phone";
import { PhotoFade as WebFade } from "../photo-fade/photo-fade.web";
import { pressTag } from "../press-name/press-name.phone";
import { pressAttributes } from "../press-name/press-name.web";
import { albumTileLook } from "./album-tile.look";
import { ALBUM_TILE_TRACK } from "./album-tile.model";
import {
  AlbumTile as PhoneTile,
  AlbumTileBar as PhoneBar,
} from "./album-tile.phone";
import { albumTileStates } from "./album-tile.states";
import { AlbumTile as WebTile, AlbumTileBar as WebBar } from "./album-tile.web";

const held = vi.hoisted(() => vi.fn());
// Its menu opens over the page, which there is none of here.
vi.mock("../menu/menu.phone", async () => {
  const { Pressable } = await import("react-native");
  const { pressTag } = await import("../press-name/press-name.phone");
  return {
    LongPress: ({
      entries,
      track,
      label,
      children,
      ...press
    }: {
      entries: unknown;
      track: string;
      label: string;
      children: ReactNode;
    }) => (
      <Pressable
        {...pressTag(track)}
        {...press}
        accessibilityLabel={label}
        onLongPress={() => held(entries)}
      >
        {children}
      </Pressable>
    ),
  };
});

describe.each(Object.entries(albumTileStates))("%s", (_, state) => {
  const { covered, ...album } = state;
  it("looks alike on both but for a finger's room, over its cover's dark", () => {
    const open = vi.fn();
    const entries = [
      { label: "Rename", icon: "edit", onSelect: vi.fn() },
    ] as const;
    const web = draw(WebTile, {
      ...album,
      cover: covered ? <i /> : null,
      onClick: open,
    });
    const phone = draw(PhoneTile, {
      ...album,
      cover: covered ? <Text /> : null,
      entries,
      onPress: open,
    });
    const { onWeb, onPhone } = drawnAlike(
      albumTileLook,
      web,
      phone,
      undefined,
      { by: "touch" },
    );
    expect(onWeb).toEqual(onPhone);
    expect(partsOnPhone(albumTileLook, phone).includes("empty")).toBe(!covered);
    const fades = covered ? 1 : 0;
    expect(web.findAllByType(WebFade)).toHaveLength(fades);
    expect(phone.findAllByType(PhoneFade)).toHaveLength(fades);
    expect(said(web)).toContain(album.title);
    const button = web.findByType("button").props;
    const press = phone.findByType(Pressable).props;
    expect(button).toMatchObject(pressAttributes(ALBUM_TILE_TRACK));
    expect(press).toMatchObject(pressTag(ALBUM_TILE_TRACK));
    act(() => {
      button.onClick();
      press.onPress();
      press.onLongPress();
    });
    expect(open).toHaveBeenCalledTimes(2);
    expect(held).toHaveBeenLastCalledWith(entries);
  });
});

it("says its name, how many it has, and who alone sees it", () => {
  const spoken = (name: string) => {
    const { title, photos, limitedTo } = albumTileStates[name]!;
    return draw(PhoneTile, {
      title,
      photos,
      limitedTo,
      cover: null,
      entries: [],
      onPress: vi.fn(),
    }).findByType(Pressable).props.accessibilityLabel;
  };
  expect(spoken("the newest")).toBe("Spring formal, 48 photos");
  expect(spoken("only its channel sees it")).toMatch(
    /^Retreat, 12 photos, .*officers/,
  );
});

it("holds an album's place in its own shape while Photos loads", () => {
  for (const lead of [false, true]) {
    const web = draw(WebBar, { lead });
    const { onWeb, onPhone } = drawnAlike(
      albumTileLook,
      web,
      draw(PhoneBar, { lead }),
    );
    expect(onWeb).toEqual(onPhone);
    expect(web.findByType("span").props.className).toContain(
      lead ? "fr:aspect-5/3" : "fr:aspect-4/5",
    );
  }
});
