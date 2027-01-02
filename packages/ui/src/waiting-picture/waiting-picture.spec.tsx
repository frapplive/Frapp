import { Pressable, StyleSheet } from "react-native";
import type { ReactTestInstance } from "react-test-renderer";
import { opacity } from "@repo/theme/tokens";
import { COMPOSER_WORDS } from "@repo/validation";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, styleOnPhone, words } from "../../testing/parts";
import { ProgressRing as PhoneRing } from "../progress/progress.phone";
import { ProgressRing as WebRing } from "../progress/progress.web";
import { UploadCover as PhoneCover } from "../upload-cover/upload-cover.phone";
import { UploadCover as WebCover } from "../upload-cover/upload-cover.web";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { waitingPictureLook } from "./waiting-picture.look";
import {
  UploadTiles as PhoneTiles,
  WaitingGif as PhoneGif,
} from "./waiting-picture.phone";
import {
  waitingGifStates,
  waitingUploadStates,
} from "./waiting-picture.states";
import {
  UploadTiles as WebTiles,
  WaitingGif as WebGif,
} from "./waiting-picture.web";

vi.mock("../haptics/haptics.phone", () => ({ selectionHaptic: vi.fn() }));

const named = (root: ReactTestInstance, of: unknown, name: string) =>
  root.findAll((at) => at.type === of && at.props.name === name);

describe.each(Object.entries(waitingUploadStates))(
  "%s",
  (_, { upload, retries, draws }) => {
    const both = () => {
      const does = { onRemove: vi.fn(), onRetry: vi.fn() };
      const props = {
        uploads: [upload],
        onRemove: does.onRemove,
        ...(retries && { onRetry: does.onRetry }),
      };
      return {
        ...does,
        web: draw(WebTiles, props),
        phone: draw(PhoneTiles, props),
      };
    };

    it("shows its picture, and what it waits for", () => {
      const { web, phone } = both();
      expect(web.findAllByType("img")).toHaveLength(draws.picture ? 1 : 0);
      expect(
        phone.findAll(({ type }) => (type as unknown) === "ExpoImage"),
      ).toHaveLength(draws.picture ? 1 : 0);
      expect(words(web)).toEqual(draws.words);
      expect(words(phone)).toEqual(draws.words);
      const ring = draws.cover === "ring" ? 1 : 0;
      expect(web.findAllByType(WebRing)).toHaveLength(ring);
      expect(phone.findAllByType(PhoneRing)).toHaveLength(ring);
      const retry = draws.cover === "retry" ? 1 : 0;
      expect(named(web, WebSymbol, "retry")).toHaveLength(retry);
      expect(named(phone, PhoneSymbol, "retry")).toHaveLength(retry);
    });

    it("looks alike on both", () => {
      const { web, phone } = both();
      const { onWeb, onPhone } = drawnAlike(waitingPictureLook, web, phone);
      expect(onWeb).toEqual(onPhone);
      for (const cover of [
        web.findByType(WebCover),
        phone.findByType(PhoneCover),
      ]) {
        expect(cover.props.shows).toBe(draws.cover);
      }
    });

    it("comes off from its corner, and is tried again where it can be", () => {
      const { web, phone, onRemove, onRetry } = both();
      const remove = COMPOSER_WORDS.removeFile(upload.name);
      web.findByProps({ "aria-label": remove }).props.onClick();
      phone
        .findAllByType(Pressable)
        .find(({ props }) => props.accessibilityLabel === remove)!
        .props.onPress();
      expect(onRemove.mock.calls).toEqual([[upload.key], [upload.key]]);
      const again = COMPOSER_WORDS.uploadFailed(upload.name);
      const retry = draws.cover === "retry";
      const onWeb = web.findAllByProps({ "aria-label": again });
      expect(onWeb).toHaveLength(retry ? 1 : 0);
      const tile = phone.findAllByType(Pressable)[0]!.props;
      expect(tile.disabled).toBe(!retry);
      if (!retry) return;
      onWeb[0]!.props.onClick();
      expect(tile.accessibilityLabel).toBe(again);
      expect(tile.accessibilityHint).toBe(upload.reason);
      tile.onPress();
      expect(onRetry.mock.calls).toEqual([[upload.key], [upload.key]]);
    });
  },
);

it("holds the photos' place while the phone copies them in", () => {
  const phone = draw(PhoneTiles, {
    uploads: [],
    pending: true,
    onRemove: vi.fn(),
  });
  expect(phone.findAllByType(PhoneRing)).toHaveLength(1);
  expect(
    phone.findAllByProps({ accessibilityLabel: COMPOSER_WORDS.photosComing })
      .length,
  ).toBeGreaterThan(0);
});

it("draws a pick still being copied out as a plain tile under its ring, not as a file", () => {
  const coming = {
    key: "p1",
    name: "Photo 1",
    picture: null,
    status: "uploading" as const,
    progress: 0,
  };
  const file = draw(PhoneTiles, { uploads: [coming], onRemove: vi.fn() });
  expect(named(file, PhoneSymbol, "attachment")).toHaveLength(1);
  const tile = draw(PhoneTiles, {
    uploads: [{ ...coming, pictureComing: true }],
    onRemove: vi.fn(),
  });
  expect(named(tile, PhoneSymbol, "attachment")).toHaveLength(0);
  expect(words(tile)).toEqual([]);
  expect(tile.findAllByType(PhoneRing)).toHaveLength(1);
  // A screen reader still hears what it is.
  expect(
    tile.findAllByProps({
      accessibilityLabel: COMPOSER_WORDS.uploading("Photo 1"),
    }).length,
  ).toBeGreaterThan(0);
});

describe("a waiting GIF", () => {
  // A press closes the hover word, which reads the window.
  beforeEach(() => vi.stubGlobal("window", globalThis));
  afterEach(() => vi.unstubAllGlobals());

  const waits = waitingGifStates["a GIF"]!;
  const both = (over: { sending?: boolean; still?: boolean; fixed?: true }) => {
    const props = {
      ...waits,
      popKey: "1",
      ...(over.sending && { sending: true }),
      ...(over.still && { still: true }),
      onChange: over.fixed ? null : vi.fn(),
      onRemove: vi.fn(),
      children: createElement("i"),
    };
    return {
      ...props,
      web: draw(WebGif, { ...props, picking: false }),
      phone: draw(PhoneGif, props),
    };
  };
  /** The GIF's own shape is a picture's, and no look's. */
  const looks = (web: ReactTestInstance, phone: ReactTestInstance) => {
    const { onWeb, onPhone } = drawnAlike(waitingPictureLook, web, phone);
    const shape = ["width", "height"];
    return {
      onWeb,
      onPhone: onPhone.map(([part, style]) => [
        part,
        part === "frame"
          ? Object.fromEntries(
              Object.entries(style as object).filter(
                ([key]) => !shape.includes(key),
              ),
            )
          : style,
      ]),
    };
  };
  const change = (web: ReactTestInstance) =>
    web.findByProps({ "aria-haspopup": "dialog" }).props;
  const tile = (phone: ReactTestInstance) =>
    phone.findAllByType(Pressable)[0]!.props;

  it("stands whole, at its own shape, the same on both", () => {
    const { web, phone } = both({});
    const { onWeb, onPhone } = looks(web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(change(web).style).toEqual({ width: 192, height: 96 });
    expect(StyleSheet.flatten(tile(phone).style)).toMatchObject({
      width: 192,
      height: 96,
    });
    expect(change(web)["aria-description"]).toBe("A wave");
    expect(tile(phone).accessibilityValue).toEqual({ text: "A wave" });
    expect(words(web)).toEqual([]);
  });

  it("says it is a GIF while it is held still", () => {
    const { web, phone } = both({ still: true });
    expect(words(web)).toEqual(["GIF"]);
    expect(words(phone)).toEqual(["GIF"]);
  });

  it("picks another in its place, unless none can be", () => {
    const free = both({});
    change(free.web).onClick();
    tile(free.phone).onPress();
    expect(free.onChange).toHaveBeenCalledTimes(2);
    const { web, phone } = both({ fixed: true });
    expect(change(web)["aria-disabled"]).toBe(true);
    change(web).onClick?.();
    expect(tile(phone).disabled).toBe(true);
  });

  it("dims and takes no press on its way with Send", () => {
    const { web, phone, onRemove } = both({ sending: true });
    expect(styleOnPhone(waitingPictureLook, phone, "place").opacity).toBe(
      opacity.inFlight,
    );
    const { onWeb, onPhone } = looks(web, phone);
    expect(onWeb).toEqual(onPhone);
    for (const at of web.findAllByType("button")) at.props.onClick?.();
    expect(onRemove).not.toHaveBeenCalled();
    for (const at of phone.findAllByType(Pressable)) {
      expect(at.props.disabled).toBe(true);
    }
  });
});
