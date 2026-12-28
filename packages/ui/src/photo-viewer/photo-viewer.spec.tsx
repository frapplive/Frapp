import { PHOTO_LOAD_FAILED } from "@repo/validation";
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
