import { MESSAGE_WORDS, PHOTO_LOAD_FAILED } from "@repo/validation";
import { createElement, Fragment, useState } from "react";
import { Keyboard } from "react-native";
import { act, type ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, said, words } from "../../testing/parts";
import { photoViewerLook } from "./photo-viewer.look";
import { PhotoViewer as PhoneViewer } from "./photo-viewer.phone";
import { photoViewerStates } from "./photo-viewer.states";
import { PhotoViewer as WebViewer } from "./photo-viewer.web";

// What stands round a photo has specs of its own; what it opens over does too.
vi.mock("../viewer/viewer.web", () => ({
  Viewer: "Viewer",
  ViewerClose: "ViewerClose",
}));
vi.mock("../menu/menu.web", () => ({ MoreMenu: "MoreMenu" }));
vi.mock("../hover-word/hover-word.web", () => ({ HoverWord: "HoverWord" }));
vi.mock("../menu/menu.phone", () => ({ Menu: "Menu" }));
vi.mock("../layer/layer.phone", () => ({ Layer: "Layer" }));
vi.mock("../haptics/haptics.phone", () => ({ pressHaptic: vi.fn() }));
vi.mock("../zoom-photo/zoom-photo.phone", () => ({ ZoomPhoto: "ZoomPhoto" }));
vi.mock("../top-name/top-name.phone", () => ({ TopName: "TopName" }));
vi.mock("../bar-main/bar-main.phone", () => ({ MainButton: "MainButton" }));
vi.mock("../bar-middle/bar-middle.phone", () => ({ Round: "Round" }));

// The browser's: it fits a zoomed photo again when its size changes.
vi.stubGlobal("window", {
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  clearTimeout,
});
vi.spyOn(Keyboard, "dismiss").mockImplementation(() => {});

const named = (root: ReactTestInstance, name: string) =>
  root.findAll(({ type }) => (type as unknown) === name);

describe.each(Object.entries(photoViewerStates))(
  "%s",
  (_, { photos, draws, ...open }) => {
    const reply = vi.fn();
    const both = () => {
      const onClose = vi.fn();
      const shared = {
        ...open,
        onShow: vi.fn(),
        onClose,
        actions: [
          { label: "Copy Image", symbol: "copy" as const, onPress: vi.fn() },
          {
            label: "Reply",
            symbol: "reply" as const,
            leaves: true,
            onPress: reply,
          },
        ],
      };
      return {
        onClose,
        web: draw(WebViewer, { ...shared, photos, tileAttribute: "data-tile" }),
        phone: draw(PhoneViewer, {
          ...shared,
          photos: photos.map(({ original, preview, ...photo }) => ({
            ...photo,
            original: { uri: original },
            preview: preview ? { uri: preview } : null,
          })),
        }),
      };
    };

    it("says what it is from, and which one of how many", () => {
      const { web, phone } = both();
      expect(words(web)).toEqual(
        [open.title, draws.place].filter((line) => line !== null),
      );
      const [top] = named(phone, "TopName");
      expect(top!.props.name).toBe(open.title);
      expect(top!.props.line?.words ?? null).toBe(draws.place);
    });

    it("draws the one that is open, and the way to the others", () => {
      const { web, phone } = both();
      const at = photos.findIndex(({ id }) => id === open.openId);
      expect(web.findByType("img").props.src).toBe(photos[at]!.original);
      expect(web.findAllByProps({ "data-viewer-chrome": true })).toHaveLength(
        photos.length > 1 ? 3 : 1,
      );
      expect(
        named(phone, "ExpoImage").map(({ props }) => props.source.uri),
      ).toEqual(photos.map(({ original }) => original));
    });

    it("closes first for what goes somewhere else", () => {
      const { web, phone, onClose } = both();
      reply.mockClear();
      const [bar] = named(phone, "Round").filter(
        ({ props }) => props.label === "Reply",
      );
      act(() => bar!.props.onPress());
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(reply).toHaveBeenCalledTimes(1);
      const [more] = named(web, "MoreMenu");
      expect(
        more!.props.entries.map((entry: { label: string }) => entry.label),
      ).toEqual(["Reply"]);
      act(() => more!.props.entries[0].onSelect());
      expect(onClose).toHaveBeenCalledTimes(2);
      // Web's waits until the focus is back on the page.
      expect(reply).toHaveBeenCalledTimes(1);
      act(() => named(web, "Viewer")[0]!.props.onClosed());
      expect(reply).toHaveBeenCalledTimes(2);
    });

    it("says it couldn't load in the same words, drawn alike", () => {
      const { web, phone } = both();
      act(() => web.findByType("img").props.onError());
      const shown = named(phone, "ExpoImage").find(
        ({ props }) => props.recyclingKey === open.openId,
      )!;
      act(() => shown.props.onError());
      const failed = web.findByProps({ role: "status" });
      expect(said(failed)).toContain(PHOTO_LOAD_FAILED);
      const { onWeb, onPhone } = drawnAlike(photoViewerLook, failed, phone);
      expect(onWeb).toEqual(onPhone);
    });
  },
);

describe("a video among the phone's pages", () => {
  const page = (id: string, video = false) => ({
    id,
    label: video ? `${id}.mp4` : `${id}.jpg`,
    original: { uri: `https://photos.example/${id}` },
    preview: { uri: `https://photos.example/${id}-small` },
    video,
  });
  const pages = [page("a"), page("clip", true), page("b"), page("reel", true)];
  type Playing = { autoPlay: boolean; onFailed: () => void };
  const open = (openId: string, photos = pages) => {
    const players: { id: string; playing: Playing }[] = [];
    const onShow = vi.fn();
    const props = {
      photos,
      openId,
      onShow,
      onClose: vi.fn(),
      title: "Spring formal",
      actions: [{ label: "Share", symbol: "share" as const, onPress: vi.fn() }],
      player: (video: { id: string }, playing: Playing) => {
        players.push({ id: video.id, playing });
        return createElement("Player", { of: video.id });
      },
    };
    return { drawn: draw(PhoneViewer, props), players, props, onShow };
  };
  const zoomOf = (drawn: ReactTestInstance) =>
    named(drawn, "ZoomPhoto").map(({ props }) => props.zooms);
  const pager = (drawn: ReactTestInstance) =>
    drawn.findAll(
      ({ props }) =>
        props.pagingEnabled && typeof props.onScroll === "function",
    )[0]!;
  const glass = (drawn: ReactTestInstance) =>
    drawn.findAll(
      ({ props, type }) =>
        typeof type === "string" && props.testID === "photo-viewer-top",
    )[0]!;

  it("has the one player, for the page in view, which plays by itself when it was opened on", () => {
    const { drawn, players } = open("clip");
    expect(named(drawn, "Player").map(({ props }) => props.of)).toEqual([
      "clip",
    ]);
    expect(players.at(-1)).toMatchObject({
      id: "clip",
      playing: { autoPlay: true },
    });
  });

  it("draws the videos beside it as their first frame, never the video", () => {
    const { drawn } = open("b");
    expect(named(drawn, "Player")).toHaveLength(0);
    expect(
      named(drawn, "ExpoImage").map(({ props }) => props.source.uri),
    ).toEqual([
      "https://photos.example/a",
      "https://photos.example/clip-small",
      "https://photos.example/b",
      "https://photos.example/reel-small",
    ]);
  });

  it("doesn't zoom a video, and keeps the drag that closes it", () => {
    const { drawn } = open("clip");
    expect(zoomOf(drawn)).toEqual([true, false, true, false]);
    for (const { props } of named(drawn, "ZoomPhoto")) {
      expect(props.dismiss.onClose).toBeTypeOf("function");
    }
  });

  it("keeps the name and the bar up over a video, whose taps are its player's", () => {
    const { drawn } = open("clip");
    act(() => named(drawn, "ZoomPhoto")[1]!.props.onTap());
    expect(glass(drawn).props.pointerEvents).toBe("box-none");
    // A photo's tap still hides them.
    const photo = open("a").drawn;
    act(() => named(photo, "ZoomPhoto")[0]!.props.onTap());
    expect(glass(photo).props.pointerEvents).toBe("none");
  });

  it("leaves the player's controls to a screen reader, and names a video as web does", () => {
    const { drawn } = open("clip");
    expect(pager(drawn).props.accessible).toBe(false);
    const photo = open("b").drawn;
    expect(pager(photo).props).toMatchObject({
      accessible: true,
      accessibilityLabel: `b.jpg, ${MESSAGE_WORDS.showPhoto(3, 4)}`,
      accessibilityActions: [
        { name: "previous", label: MESSAGE_WORDS.previousVideo },
        { name: "next", label: MESSAGE_WORDS.nextVideo },
      ],
    });
  });

  it("says a video that can't play in web's words, with its actions still there", () => {
    const { drawn, players } = open("clip");
    act(() => players.at(-1)!.playing.onFailed());
    expect(named(drawn, "Player")).toHaveLength(0);
    expect(said(drawn)).toContain(MESSAGE_WORDS.videoFailed);
    expect(said(drawn)).not.toContain(PHOTO_LOAD_FAILED);
    expect(named(drawn, "Round").map(({ props }) => props.label)).toEqual([
      "Share",
    ]);
    expect(pager(drawn).props).toMatchObject({
      accessible: true,
      accessibilityLabel: `clip.mp4, ${MESSAGE_WORDS.showVideo(2, 4)}`,
    });
  });

  it("stays failed when the message's links are read again", () => {
    // A holder that hands the viewer fresh links on a press.
    function Held() {
      const [photos, setPhotos] = useState(pages);
      return createElement(
        Fragment,
        null,
        createElement("Reread", {
          onPress: () =>
            setPhotos(
              pages.map((one) => ({
                ...one,
                original: { uri: `${one.original.uri}?fresh` },
              })),
            ),
        }),
        createElement(PhoneViewer, {
          photos,
          openId: "clip",
          onShow: vi.fn(),
          onClose: vi.fn(),
          title: "Spring formal",
          player: (video, playing) =>
            createElement("Player", { of: video.id, ...playing }),
        }),
      );
    }
    const drawn = draw(Held, {});
    act(() => named(drawn, "Player")[0]!.props.onFailed());
    act(() => named(drawn, "Reread")[0]!.props.onPress());
    expect(named(drawn, "Player")).toHaveLength(0);
    expect(said(drawn)).toContain(MESSAGE_WORDS.videoFailed);
  });
});
