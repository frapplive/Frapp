/** @vitest-environment jsdom */
import React, { useEffect } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { act } from "react";
import { BackHandler, Keyboard, Text } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PHOTO_LOAD_FAILED } from "@repo/validation";
import { FrappThemeProvider } from "@/lib/theme";
import { stackScreen } from "@/test/stack-screen";

// The pager's pages, drawn: the viewer's photos live inside its list.
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});

const share = vi.hoisted(() => ({ result: true }));
const attachments = vi.hoisted(() => ({
  data: undefined as Record<string, unknown>[] | undefined,
  calls: [] as unknown[][],
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    // The viewer reads the message's images through the row's query.
    useMessageAttachments: (...args: unknown[]) => {
      attachments.calls.push(args);
      return { isPending: false, isError: false, data: attachments.data };
    },
  };
});
vi.mock("@/lib/chat/share-attachment", () => ({
  shareAttachment: vi.fn(async () => share.result),
}));

import { InOverlayLayer } from "@/components/overlay-layer";
import { shareAttachment } from "@/lib/chat/share-attachment";
import { chatPhotoCacheKey } from "@/lib/chat/photo-cache";
import {
  ImageViewer,
  useImageViewer,
  type ImageViewerState,
} from "./image-viewer";
import type { ViewerImage } from "@repo/chat-core/attachments";

/**
 * The chat thread's image viewer on mobile (#2874), on the shared photo pager
 * (`components/photo-pager.tsx`, whose own spec pins the pager). A real pinch
 * or swipe needs a device; `lib/chat/image-zoom.spec.ts` pins the zoom
 * arithmetic, and this pins the rest: it opens the message's images in the
 * pager on the tapped one, pages through them, closes (Android's back button
 * included), shares the image it is showing, holds the swipe while a photo is
 * zoomed, and feeds its gestures to that arithmetic the right way round. The
 * gesture mock in `vitest.setup.ts` records each callback so a test can run
 * it.
 */
function image(n: number): ViewerImage {
  return {
    id: `att-${n}`,
    filename: `photo-${n}.png`,
    contentType: "image/png",
    url: `https://example.test/signed/photo-${n}.png`,
    previewUrl: null,
  };
}

let viewer!: ImageViewerState;

/** The attachment rows the query hands back for these images. */
function rows(images: ViewerImage[]) {
  return images.map((picked) => ({
    id: picked.id,
    message_id: "msg-1",
    filename: picked.filename,
    content_type: picked.contentType,
    byte_size: 1024,
    width: null,
    height: null,
    download_url: picked.url,
  }));
}

/** Opens the viewer on message `msg-1`'s images, at `index`. */
function openOn(images: ViewerImage[], index: number) {
  attachments.data = rows(images);
  act(() =>
    viewer.open({
      channelId: "chan-1",
      messageId: "msg-1",
      imageId: images[index]!.id,
    }),
  );
}

/** Hands the test the screen's viewer state after every commit. */
function Harness({ onState }: { onState: (state: ImageViewerState) => void }) {
  const state = useImageViewer();
  useEffect(() => onState(state));
  return <ImageViewer viewer={state} />;
}

function screen() {
  return (
    <FrappThemeProvider>
      <Harness
        onState={(state) => {
          viewer = state;
        }}
      />
    </FrappThemeProvider>
  );
}

function render() {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(screen());
  });
  return tree;
}

/** Renders again, as a refetch landing would. */
function rerender(tree: ReactTestRenderer) {
  act(() => tree.update(screen()));
}

function button(tree: ReactTestRenderer, label: string) {
  return tree.root
    .findAllByProps({ accessibilityRole: "button" })
    .find((node) => node.props.accessibilityLabel === label)!;
}

/** The pager's list of pages. */
function list(tree: ReactTestRenderer) {
  return tree.root.find((node) => (node.type as unknown) === "FlatList");
}

/** Every page's photo, in order: `expo-image`, drawn from disk when it has it. */
function photos(tree: ReactTestRenderer) {
  return tree.root.findAllByType("ExpoImage" as unknown as React.ElementType);
}

/** Swipes the pager onto page `index`, as a fling coming to rest does. */
function swipeTo(tree: ReactTestRenderer, index: number) {
  const pages = list(tree);
  const { offset } = pages.props.getItemLayout(null, index);
  act(() =>
    pages.props.onMomentumScrollEnd({
      nativeEvent: { contentOffset: { x: offset } },
    }),
  );
}

function textOf(tree: ReactTestRenderer): string {
  return JSON.stringify(tree.toJSON());
}

beforeEach(() => {
  vi.clearAllMocks();
  share.result = true;
  attachments.data = undefined;
  attachments.calls = [];
});

describe("opening and closing", () => {
  it("draws nothing until an image is opened", () => {
    expect(render().toJSON()).toBeNull();
  });

  it("opens the message's images in the shared pager, on the tapped one", () => {
    const tree = render();
    openOn([image(1), image(2), image(3)], 1);

    expect(tree.root.findAllByType(InOverlayLayer)).toHaveLength(1);
    expect(list(tree).props.initialScrollIndex).toBe(1);
    expect(textOf(tree)).toContain("2 of 3");
    expect(photos(tree).map((photo) => photo.props.source.uri)).toEqual([
      image(1).url,
      image(2).url,
      image(3).url,
    ]);
  });

  it("keys the photo by file, not URL, and shows the thread's preview while the original loads", () => {
    const tree = render();
    attachments.data = [
      {
        ...rows([image(1)])[0]!,
        preview_url: "https://example.test/signed/preview-1.jpg",
      },
    ];
    act(() =>
      viewer.open({
        channelId: "chan-1",
        messageId: "msg-1",
        imageId: "att-1",
      }),
    );

    const [photo] = photos(tree);
    expect(photo!.props.source).toEqual({
      uri: image(1).url,
      cacheKey: chatPhotoCacheKey("att-1", "original"),
    });
    expect(photo!.props.placeholder).toEqual({
      uri: "https://example.test/signed/preview-1.jpg",
      cacheKey: chatPhotoCacheKey("att-1", "preview"),
    });
  });

  it("dismisses the keyboard, which would cover the image", () => {
    render();
    openOn([image(1)], 0);
    expect(Keyboard.dismiss).toHaveBeenCalled();
  });

  it("closes from the pager's close", () => {
    const tree = render();
    openOn([image(1)], 0);
    act(() => button(tree, "Close photo").props.onPress());

    expect(tree.toJSON()).toBeNull();
    expect(viewer.target).toBeNull();
  });

  // What a back press does, and when focus is sent, are `lib/overlay.spec.tsx`'s
  // to pin. These pin that the viewer hands the hooks the right open state.

  it("closes on Android's back button instead of leaving the thread", () => {
    const tree = render();
    openOn([image(1)], 0);

    const addListener = vi.mocked(BackHandler.addEventListener);
    expect(addListener).toHaveBeenCalledWith(
      "hardwareBackPress",
      expect.any(Function),
    );
    const handler = addListener.mock.calls.at(-1)![1];
    act(() => {
      (handler as () => boolean)();
    });

    expect(tree.toJSON()).toBeNull();
  });

  it("holds the iOS edge swipe only while an image is open", () => {
    // A swipe to the next image, or a pan on a zoomed one, that started near
    // the edge must not pop the thread (`spec/ui/mobile/navigation.md`
    // § Going back).
    const { navigation } = stackScreen([{ name: "(tabs)" }], null);
    const onStack = () =>
      stackScreen([{ name: "(tabs)" }], screen(), "stack", navigation).element;
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(onStack());
    });
    expect(navigation.setOptions).not.toHaveBeenCalled();

    openOn([image(1)], 0);
    expect(navigation.setOptions).toHaveBeenLastCalledWith({
      gestureEnabled: false,
    });

    act(() => button(tree, "Close photo").props.onPress());
    expect(navigation.setOptions).toHaveBeenLastCalledWith({
      gestureEnabled: true,
    });
  });

  it("holds the back button only while an image is open", () => {
    // Held while closed, it would swallow every back press on the thread.
    const tree = render();
    const addListener = vi.mocked(BackHandler.addEventListener);
    expect(addListener).not.toHaveBeenCalled();

    openOn([image(1)], 0);
    expect(addListener).toHaveBeenCalledTimes(1);
    const subscription = addListener.mock.results[0]!.value as {
      remove: ReturnType<typeof vi.fn>;
    };

    act(() => button(tree, "Close photo").props.onPress());
    expect(subscription.remove).toHaveBeenCalledTimes(1);
  });

  it("draws no filename and no words on its controls", () => {
    // A filename is whatever the sender's phone called the file. The
    // controls are icons.
    const tree = render();
    openOn([image(1), image(2)], 0);

    const drawn = tree.root
      .findAllByType(Text)
      .map((node) => JSON.stringify(node.props.children));
    expect(drawn.join(" ")).not.toContain("photo-1.png");
    for (const label of ["Close photo", "Share photo"]) {
      expect(button(tree, label).findAllByType(Text)).toHaveLength(0);
    }
  });

  it("names each page as the pager does, and says how to zoom", () => {
    const tree = render();
    openOn([image(1), image(2)], 0);
    const pages = tree.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "image",
    );

    expect(pages.map((page) => page.props.accessibilityLabel)).toEqual([
      "Photo 1 of 2",
      "Photo 2 of 2",
    ]);
    expect(pages[0]!.props.accessibilityHint).toBe(
      "Pinch or double-tap to zoom",
    );
  });

  it("puts Share beside the close, in the pager's corner", () => {
    const tree = render();
    openOn([image(1)], 0);
    const close = button(tree, "Close photo");
    // The close's own `PhotoPagerButton`, then the row it sits in.
    const corner = close.parent!.parent!;

    expect(
      corner.findAll(
        (node) =>
          node.props.accessibilityRole === "button" &&
          node.props.accessibilityLabel === "Share photo",
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe("paging through a message's images", () => {
  it("follows a swipe, so the counter and the share are about the photo showing", () => {
    const tree = render();
    openOn([image(1), image(2), image(3)], 0);

    swipeTo(tree, 2);

    expect(viewer.target?.imageId).toBe("att-3");
    expect(textOf(tree)).toContain("3 of 3");
  });

  it("has no counter for a single image", () => {
    const tree = render();
    openOn([image(1)], 0);
    const counter = tree.root
      .findAllByType(Text)
      .find((node) => node.props.accessibilityLiveRegion === "polite")!;
    expect(counter.props.children).toBe("");
  });

  it("has no chevrons of its own: the pager pages by swipe", () => {
    const tree = render();
    openOn([image(1), image(2)], 0);
    expect(button(tree, "Next image")).toBeUndefined();
    expect(button(tree, "Previous image")).toBeUndefined();
  });
});

describe("a photo that can't load", () => {
  /** Opens one image whose thread preview is `preview`. */
  function openWithPreview(preview: string | null) {
    const tree = render();
    attachments.data = [{ ...rows([image(1)])[0]!, preview_url: preview }];
    act(() =>
      viewer.open({
        channelId: "chan-1",
        messageId: "msg-1",
        imageId: "att-1",
      }),
    );
    return tree;
  }

  it("says so in the words every viewer uses", () => {
    const tree = openWithPreview(null);

    act(() => photos(tree)[0]!.props.onError());

    expect(textOf(tree)).toContain(PHOTO_LOAD_FAILED);
    expect(photos(tree)).toHaveLength(0);
  });

  it("keeps the thread's preview as the photo when the original fails", () => {
    const tree = openWithPreview("https://example.test/signed/preview-1.jpg");

    act(() => photos(tree)[0]!.props.onError());

    expect(photos(tree)[0]!.props.source).toEqual({
      uri: "https://example.test/signed/preview-1.jpg",
      cacheKey: chatPhotoCacheKey("att-1", "preview"),
    });
    expect(textOf(tree)).not.toContain(PHOTO_LOAD_FAILED);

    act(() => photos(tree)[0]!.props.onError());
    expect(textOf(tree)).toContain(PHOTO_LOAD_FAILED);
  });

  it("tries again with the fresh URL a refetch hands back", () => {
    const tree = openWithPreview(null);
    act(() => photos(tree)[0]!.props.onError());
    expect(photos(tree)).toHaveLength(0);

    attachments.data = rows([
      { ...image(1), url: "https://example.test/signed/fresh.png" },
    ]);
    rerender(tree);

    expect(photos(tree)[0]!.props.source.uri).toBe(
      "https://example.test/signed/fresh.png",
    );
  });

  it("lets the swipe go when a zoomed photo fails, and starts the next load fitted", () => {
    const tree = openWithPreview(null);
    const detector = tree.root.findByType(
      "GestureDetector" as unknown as React.ElementType,
    );
    const pinch = (
      detector.props.gesture as {
        gestures: {
          gestures: { kind: string; handlers: Record<string, () => void> }[];
        }[];
      }
    ).gestures[1]!.gestures.find((gesture) => gesture.kind === "pinch")!;
    act(() => pinch.handlers.onStart!());
    expect(list(tree).props.scrollEnabled).toBe(false);

    act(() => photos(tree)[0]!.props.onError());

    expect(list(tree).props.scrollEnabled).toBe(true);
  });
});

describe("saving or sharing", () => {
  it("shares the image it is showing", async () => {
    const tree = render();
    openOn([image(1), image(2)], 0);
    swipeTo(tree, 1);

    await act(async () => {
      button(tree, "Share photo").props.onPress();
    });

    expect(shareAttachment).toHaveBeenCalledWith(
      image(2),
      expect.any(Function),
    );
    expect(textOf(tree)).not.toContain("Couldn");
  });

  it("says so when it couldn't, and forgets it on the next image", async () => {
    share.result = false;
    const tree = render();
    openOn([image(1), image(2)], 0);

    await act(async () => {
      button(tree, "Share photo").props.onPress();
    });
    expect(textOf(tree)).toContain("Couldn't share that photo.");

    swipeTo(tree, 1);
    expect(textOf(tree)).not.toContain("Couldn");
  });
});

describe("fresh signed URLs", () => {
  it("reads the images through the row's own query, live, without refetching on open", () => {
    // Enabled, so it refetches the hour-long signed URLs when the app comes
    // back to the foreground; no refetch on mount, which would mint new URLs
    // and reload the image under a pinch.
    render();
    openOn([image(1)], 0);

    expect(attachments.calls).toContainEqual([
      "chan-1",
      "msg-1",
      true,
      { refetchOnMount: false },
    ]);
  });

  it("shows the URL a refetch hands back, not the one it opened with", () => {
    // Signed URLs last an hour; the query refetches when the app comes back
    // to the foreground, and an open viewer must use the new one.
    const tree = render();
    openOn([image(1)], 0);

    attachments.data = rows([
      { ...image(1), url: "https://example.test/signed/fresh.png" },
    ]);
    rerender(tree);

    expect(photos(tree)[0]!.props.source).toEqual({
      uri: "https://example.test/signed/fresh.png",
      cacheKey: chatPhotoCacheKey("att-1", "original"),
    });
  });

  it("closes when a refetch no longer lists the image", () => {
    const tree = render();
    openOn([image(1), image(2)], 1);

    attachments.data = rows([image(1)]);
    rerender(tree);

    expect(tree.toJSON()).toBeNull();
    expect(viewer.target).toBeNull();
  });

  it("keeps a zoomed photo's hold on the swipe when a refetch drops another", () => {
    const tree = render();
    openOn([image(1), image(2), image(3)], 2);
    const detectors = tree.root.findAllByType(
      "GestureDetector" as unknown as React.ElementType,
    );
    const third = detectors[2]!.props.gesture as {
      gestures: {
        gestures: { kind: string; handlers: Record<string, () => void> }[];
      }[];
    };
    act(() =>
      third.gestures[1]!.gestures.find((gesture) => gesture.kind === "pinch")!
        .handlers.onStart!(),
    );
    expect(list(tree).props.scrollEnabled).toBe(false);

    attachments.data = rows([image(1), image(3)]);
    rerender(tree);

    expect(list(tree).props.scrollEnabled).toBe(false);
  });

  it("lets the swipe go when the zoomed photo itself is dropped", () => {
    const tree = render();
    openOn([image(1), image(2)], 0);
    const first = tree.root.findAllByType(
      "GestureDetector" as unknown as React.ElementType,
    )[0]!.props.gesture as {
      gestures: {
        gestures: { kind: string; handlers: Record<string, () => void> }[];
      }[];
    };
    act(() =>
      first.gestures[1]!.gestures.find((gesture) => gesture.kind === "pinch")!
        .handlers.onStart!(),
    );
    // Swiped away is impossible while held, so drop it by a refetch that
    // keeps the viewer on the other one.
    act(() => viewer.show("att-2"));
    attachments.data = rows([image(2)]);
    rerender(tree);

    expect(list(tree).props.scrollEnabled).toBe(true);
  });

  it("stays on the same photo when a refetch drops another", () => {
    const tree = render();
    openOn([image(1), image(2), image(3)], 2);

    attachments.data = rows([image(1), image(3)]);
    rerender(tree);

    expect(viewer.target?.imageId).toBe("att-3");
    expect(textOf(tree)).toContain("2 of 2");
  });
});

describe("state that belongs to one open", () => {
  it("forgets a failed share once the viewer closes", async () => {
    share.result = false;
    const tree = render();
    openOn([image(1)], 0);
    await act(async () => {
      button(tree, "Share photo").props.onPress();
    });
    expect(textOf(tree)).toContain("Couldn");

    act(() => button(tree, "Close photo").props.onPress());
    openOn([image(1)], 0);

    expect(textOf(tree)).not.toContain("Couldn");
  });

  it("presents no share sheet for an image the member has since closed", async () => {
    // The download can take seconds. `shareAttachment` asks before it
    // presents, and the answer must be no once the viewer has closed.
    let finish!: (shared: boolean) => void;
    vi.mocked(shareAttachment).mockImplementationOnce(
      () => new Promise<boolean>((resolve) => (finish = resolve)),
    );
    const tree = render();
    openOn([image(1)], 0);
    act(() => button(tree, "Share photo").props.onPress());
    const shouldPresent = vi.mocked(shareAttachment).mock.calls[0]![1]!;
    expect(shouldPresent()).toBe(true);

    act(() => button(tree, "Close photo").props.onPress());
    expect(shouldPresent()).toBe(false);

    await act(async () => finish(true));
    expect(tree.toJSON()).toBeNull();
  });

  it("presents no share sheet for an image the member has swiped away from", () => {
    vi.mocked(shareAttachment).mockImplementationOnce(
      () => new Promise<boolean>(() => {}),
    );
    const tree = render();
    openOn([image(1), image(2)], 0);
    act(() => button(tree, "Share photo").props.onPress());
    const shouldPresent = vi.mocked(shareAttachment).mock.calls[0]![1]!;

    swipeTo(tree, 1);

    expect(shouldPresent()).toBe(false);
  });
});

describe("the zoom gestures", () => {
  type Handlers = Record<string, (...args: unknown[]) => void>;
  type Built = { kind: string; handlers?: Handlers; gestures?: Built[] };

  const STAGE = { width: 400, height: 800 };

  /** The view the gestures zoom and pan. */
  function zoomed(tree: ReactTestRenderer) {
    return tree.root.find((node) => (node.type as unknown) === "Animated.View");
  }

  /** The viewer's gestures, found by kind in the composed tree. */
  function gestures(tree: ReactTestRenderer) {
    const root = tree.root.findByType(
      "GestureDetector" as unknown as React.ElementType,
    ).props.gesture as Built;
    const found: Record<string, Handlers> = {};
    const walk = (node: Built) => {
      if (node.handlers) found[node.kind] = node.handlers;
      node.gestures?.forEach(walk);
    };
    walk(root);
    return found;
  }

  function transform(tree: ReactTestRenderer) {
    const [, zoom] = zoomed(tree).props.style as [
      unknown,
      { transform: Record<string, number>[] },
    ];
    return Object.assign({}, ...zoom.transform) as {
      translateX: number;
      translateY: number;
      scale: number;
    };
  }

  function openZoomable(natural?: { width: number; height: number }) {
    const tree = render();
    openOn([image(1)], 0);
    const stage = tree.root.findByType(
      "GestureDetector" as unknown as React.ElementType,
    ).children[0] as ReactTestRenderer["root"];
    act(() =>
      stage.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, ...STAGE } },
      }),
    );
    if (natural) {
      act(() => photos(tree)[0]!.props.onLoad({ source: natural }));
    }
    return tree;
  }

  it("composes a pinch, a pan and a double-tap", () => {
    const found = gestures(openZoomable());
    expect(Object.keys(found).sort()).toEqual(["pan", "pinch", "tap"]);
  });

  it("zooms a pinch into the fingers, measured from the stage's centre", () => {
    const tree = openZoomable();
    // Fingers 100pt right of the centre: that point must stay put.
    gestures(tree).pinch!.onChange!({
      scaleChange: 2,
      focalX: STAGE.width / 2 + 100,
      focalY: STAGE.height / 2,
    });

    expect(transform(tree)).toEqual({
      translateX: -100,
      translateY: 0,
      scale: 2,
    });
  });

  it("pans only once zoomed", () => {
    const tree = openZoomable();
    const found = gestures(tree);

    found.pan!.onChange!({ changeX: 30, changeY: 0 });
    expect(transform(tree).translateX).toBe(0);

    found.pinch!.onChange!({
      scaleChange: 2,
      focalX: STAGE.width / 2,
      focalY: STAGE.height / 2,
    });
    found.pan!.onChange!({ changeX: 30, changeY: 0 });
    expect(transform(tree).translateX).toBe(30);
  });

  it("brings a letterboxed image back to its own edges, not the stage's, when the fingers lift", () => {
    // A 4:3 photo draws 400x300 on the 400x800 stage.
    const tree = openZoomable({ width: 4000, height: 3000 });
    const found = gestures(tree);
    found.pinch!.onChange!({
      scaleChange: 4,
      focalX: STAGE.width / 2,
      focalY: STAGE.height / 2,
    });
    found.pan!.onChange!({ changeX: 0, changeY: 900 });

    act(() => found.pan!.onEnd!());

    // 4x300 = 1200 tall on an 800 stage: 200 of travel either way.
    expect(transform(tree).translateY).toBe(200);
  });

  it("holds the pager's swipe while the photo is zoomed, and lets it go once it fits", () => {
    const tree = openZoomable();
    const found = gestures(tree);
    expect(list(tree).props.scrollEnabled).toBe(true);

    // Two fingers down: zooming, not paging.
    act(() => found.pinch!.onStart!());
    expect(list(tree).props.scrollEnabled).toBe(false);

    // Pinched back under fit: it settles fitted, and the swipe is back.
    found.pinch!.onChange!({
      scaleChange: 0.5,
      focalX: STAGE.width / 2,
      focalY: STAGE.height / 2,
    });
    act(() => found.pinch!.onEnd!());
    expect(list(tree).props.scrollEnabled).toBe(true);

    act(() =>
      found.tap!.onEnd!({ x: STAGE.width / 2, y: STAGE.height / 2 }, true),
    );
    expect(list(tree).props.scrollEnabled).toBe(false);
    act(() =>
      found.tap!.onEnd!({ x: STAGE.width / 2, y: STAGE.height / 2 }, true),
    );
    expect(list(tree).props.scrollEnabled).toBe(true);
  });

  /** One finger down at (`x`, `y`), or two fingers, for the pan's touch events. */
  const touches = (n: number, x = 0, y = 0) => ({
    numberOfTouches: n,
    allTouches: Array.from({ length: n }, () => ({
      absoluteX: x,
      absoluteY: y,
    })),
  });
  const manager = () => ({ activate: vi.fn(), fail: vi.fn() });

  it("activates its pan by hand, so a fitted photo's drag is the pager's swipe", () => {
    const tree = openZoomable();
    const root = tree.root.findByType(
      "GestureDetector" as unknown as React.ElementType,
    ).props.gesture as {
      gestures: {
        gestures: { kind: string; config?: Record<string, unknown> }[];
      }[];
    };
    const pan = root.gestures[1]!.gestures.find((g) => g.kind === "pan")!;
    expect(pan.config).toMatchObject({ manualActivation: true });
  });

  it("gives a fitted photo's one-finger drag to the swipe, past the slop", () => {
    const found = gestures(openZoomable());
    found.pan!.onTouchesDown!(touches(1, 100, 100));

    const jitter = manager();
    found.pan!.onTouchesMove!(touches(1, 103, 100), jitter);
    expect(jitter.fail).not.toHaveBeenCalled();
    expect(jitter.activate).not.toHaveBeenCalled();

    const drag = manager();
    found.pan!.onTouchesMove!(touches(1, 140, 100), drag);
    expect(drag.fail).toHaveBeenCalled();
    expect(drag.activate).not.toHaveBeenCalled();
  });

  it("pans a zoomed photo with one finger only past the slop, so a double-tap still fits it", () => {
    const tree = openZoomable();
    const found = gestures(tree);
    found.pinch!.onChange!({
      scaleChange: 2,
      focalX: STAGE.width / 2,
      focalY: STAGE.height / 2,
    });
    found.pan!.onTouchesDown!(touches(1, 100, 100));

    const jitter = manager();
    found.pan!.onTouchesMove!(touches(1, 102, 101), jitter);
    expect(jitter.activate).not.toHaveBeenCalled();
    expect(jitter.fail).not.toHaveBeenCalled();

    const drag = manager();
    found.pan!.onTouchesMove!(touches(1, 130, 100), drag);
    expect(drag.activate).toHaveBeenCalled();
  });

  it("pans with two fingers from the first move, so a pinch from fitted follows them", () => {
    const found = gestures(openZoomable());
    const pinchPan = manager();
    found.pan!.onTouchesMove!(touches(2), pinchPan);
    expect(pinchPan.activate).toHaveBeenCalled();
    expect(pinchPan.fail).not.toHaveBeenCalled();
  });

  it("leaves a running pan alone, even if a pinch brings the photo back to fit", () => {
    const found = gestures(openZoomable());
    found.pan!.onStart!();
    found.pan!.onTouchesDown!(touches(1, 0, 0));
    const running = manager();
    found.pan!.onTouchesMove!(touches(1, 200, 0), running);
    expect(running.fail).not.toHaveBeenCalled();
    expect(running.activate).not.toHaveBeenCalled();

    found.pan!.onFinalize!();
    const next = manager();
    found.pan!.onTouchesMove!(touches(1, 200, 0), next);
    expect(next.fail).toHaveBeenCalled();
  });

  it("double-tap zooms in, and again fits", () => {
    const tree = openZoomable();
    const tap = gestures(tree).tap!;

    act(() => tap.onEnd!({ x: STAGE.width / 2, y: STAGE.height / 2 }, true));
    expect(transform(tree).scale).toBe(2.5);

    act(() => tap.onEnd!({ x: STAGE.width / 2, y: STAGE.height / 2 }, true));
    expect(transform(tree)).toEqual({ translateX: 0, translateY: 0, scale: 1 });
  });
});
