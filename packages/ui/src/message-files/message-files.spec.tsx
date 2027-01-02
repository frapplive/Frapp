import { createElement } from "react";
import { Pressable } from "react-native";
import type { ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  PHONE_PRESS_NAME_PROP,
  WEB_PRESS_NAME_ATTRIBUTE,
} from "@repo/observability";
import { COMPOSER_WORDS } from "@repo/validation";
import { draw, drawnAlike, styleOnPhone, words } from "../../testing/parts";
import { PictureMark as PhoneMark } from "../picture-mark/picture-mark.phone";
import { PictureMark as WebMark } from "../picture-mark/picture-mark.web";
import { PlayMark as PhonePlay } from "../play-mark/play-mark.phone";
import { PlayMark as WebPlay } from "../play-mark/play-mark.web";
import * as phoneCovers from "../upload-cover/upload-cover.phone";
import * as webCovers from "../upload-cover/upload-cover.web";
import { messageFilesLook } from "./message-files.look";
import { photoSays, wholeShape } from "./message-files.model";
import * as phoneParts from "./message-files.phone";
import {
  messageFileStates,
  messageGifStates,
  messagePhotoStates,
  messageUploadStates,
} from "./message-files.states";
import * as webParts from "./message-files.web";

const alike = (web: ReactTestInstance, phone: ReactTestInstance) => {
  const { onWeb, onPhone } = drawnAlike(messageFilesLook, web, phone);
  expect(onWeb).toEqual(onPhone);
};
const picture = createElement("picture");
/** What PostHog records a press on it as, on each side. */
const pressedAs = (node: ReactTestInstance) =>
  node.props[WEB_PRESS_NAME_ATTRIBUTE] ?? node.props[PHONE_PRESS_NAME_PROP];
const sized = (node: ReactTestInstance) => {
  const { width, maxWidth, minHeight, aspectRatio } = node.props.style ?? {};
  return { width, maxWidth, minHeight, aspectRatio };
};

it("records each press by what it does, never by the file's name", () => {
  const name = "Formal budget.pdf";
  const { MessageFile, MessagePhoto, MessageGif } = phoneParts;
  const gif = {
    edges: { width: 2, height: 1 },
    title: name,
    still: true,
    playing: false,
    onToggle: vi.fn(),
    children: picture,
  };
  const onWeb = [
    draw(webParts.MessageFile, { name, onOpen: vi.fn() }).findByType("button"),
    draw(webParts.MessageFile, { name, href: "/file" }).findByType("a"),
    draw(webParts.MessagePhoto, {
      name,
      onOpen: vi.fn(),
      children: picture,
    }).findByType("button"),
    draw(webParts.MessagePhoto, {
      name,
      video: true,
      onOpen: vi.fn(),
      children: picture,
    }).findByType("button"),
    draw(webParts.MessageGif, gif).findByType("button"),
  ];
  expect(onWeb.map(pressedAs)).toEqual([
    "Open file",
    "Download file",
    "Open photo",
    "Open video",
    "Play GIF",
  ]);
  const onPhone = [
    draw(MessageFile, { name, onOpen: vi.fn() }),
    draw(MessagePhoto, { name, onOpen: vi.fn(), children: picture }),
    draw(MessagePhoto, {
      name,
      video: true,
      onOpen: vi.fn(),
      children: picture,
    }),
    draw(MessageGif, gif),
  ].map((drawn) => pressedAs(drawn.findByType(Pressable)));
  expect(onPhone).toEqual([
    "Open file",
    "Open photo",
    "Open video",
    "Play GIF",
  ]);
});

describe.each(Object.entries(messagePhotoStates))("%s", (_, state) => {
  const both = () => {
    const onOpen = vi.fn();
    const props = {
      ...state,
      name: "formal.jpg",
      onOpen,
      children: picture,
    };
    return {
      onOpen,
      web: draw(webParts.MessagePhoto, props),
      phone: draw(phoneParts.MessagePhoto, props),
    };
  };

  it("looks alike, says what it opens and opens it", () => {
    const { web, phone, onOpen } = both();
    // A whole one's shape is its picture's, not the look's.
    if (!state.whole) alike(web, phone);
    const button = web.findByType("button");
    const press = phone.findByType(Pressable);
    const says = photoSays("formal.jpg", state);
    expect(button.props["aria-label"]).toBe(says);
    expect(press.props.accessibilityLabel).toBe(says);
    button.props.onClick();
    press.props.onPress();
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("wears its play mark and its length only on a video", () => {
    const { web, phone } = both();
    const plays = state.video ? 1 : 0;
    expect(web.findAllByType(WebPlay)).toHaveLength(plays);
    expect(phone.findAllByType(PhonePlay)).toHaveLength(plays);
    const lengths = state.length ? [state.length] : [];
    for (const marks of [
      web.findAllByType(WebMark),
      phone.findAllByType(PhoneMark),
    ]) {
      expect(marks.map((mark) => mark.props.words)).toEqual(lengths);
    }
  });

  it("holds its place, in its own shape, before there is one to open", () => {
    const waiting = { ...state, video: false, length: null };
    const web = draw(webParts.MessagePhoto, waiting);
    const phone = draw(phoneParts.MessagePhoto, waiting);
    expect(web.findAllByType("button")).toHaveLength(0);
    expect(phone.findAllByType(Pressable)).toHaveLength(0);
    const { width } = styleOnPhone(messageFilesLook, phone, "photo");
    expect(width).toBe(state.whole ? wholeShape(state.whole).width : 132);
    if (state.whole) {
      expect(sized(web.findByType("span"))).toEqual(wholeShape(state.whole));
    }
  });
});

describe.each(Object.entries(messageUploadStates))(
  "the sender's own, one %s",
  (_, upload) => {
    it.each([
      ["photo", "MessagePhoto", "UploadCover"],
      ["file", "MessageFile", "UploadMark"],
    ] as const)("says so over a %s, pressed only to retry", (_, part, mark) => {
      const onRetry = vi.fn();
      const props = {
        name: "flyer.png",
        upload: { ...upload, onRetry },
        children: picture,
      };
      const web = draw(webParts[part], props);
      const phone = draw(phoneParts[part], props);
      alike(web, phone);
      for (const at of [
        web.findByType(webCovers[mark]),
        phone.findByType(phoneCovers[mark]),
      ]) {
        expect(at.props.shows).toBe(upload.shows);
      }
      const presses = upload.shows === "retry" ? 1 : 0;
      const label = COMPOSER_WORDS.uploadFailed("flyer.png");
      const onWeb = web.findAllByType("button");
      const onPhone = phone.findAllByType(Pressable);
      expect(onWeb.map(({ props }) => props["aria-label"])).toEqual(
        presses ? [label] : [],
      );
      expect(onPhone.map(({ props }) => props.accessibilityLabel)).toEqual(
        presses ? [label] : [],
      );
      onWeb[0]?.props.onClick();
      onPhone[0]?.props.onPress();
      expect(onRetry).toHaveBeenCalledTimes(presses * 2);
    });
  },
);

describe("a picture on its own", () => {
  it("keeps its shape inside the box, never larger than it is", () => {
    expect(wholeShape({ width: 1600, height: 800 })).toMatchObject({
      width: 320,
      aspectRatio: 2,
    });
    expect(wholeShape({ width: 800, height: 1600 }).width).toBe(160);
    expect(wholeShape({ width: 90, height: 60 }).width).toBe(90);
  });
});

describe.each(Object.entries(messageGifStates))("%s", (_, state) => {
  it("is a press only while it is held still", () => {
    const onToggle = vi.fn();
    const props = { ...state, onToggle, children: picture };
    const web = draw(webParts.MessageGif, props);
    const phone = draw(phoneParts.MessageGif, props);
    const button = web.findAllByType("button");
    const press = phone.findByType(Pressable).props;
    expect(button).toHaveLength(state.still ? 1 : 0);
    expect(press.accessibilityRole).toBe(state.still ? "button" : "image");
    button[0]?.props.onClick();
    press.onPress?.();
    expect(onToggle).toHaveBeenCalledTimes(state.still ? 2 : 0);
    const marks = state.still ? 1 : 0;
    expect(web.findAllByType(WebMark)).toHaveLength(marks);
    expect(phone.findAllByType(PhoneMark)).toHaveLength(marks);
  });
});

it("drops the mark while a held one plays, and offers to pause it", () => {
  const props = {
    ...messageGifStates["a GIF held still"]!,
    playing: true,
    onToggle: vi.fn(),
    children: picture,
  };
  expect(draw(webParts.MessageGif, props).findAllByType(WebMark)).toEqual([]);
  const phone = draw(phoneParts.MessageGif, props);
  expect(phone.findAllByType(PhoneMark)).toEqual([]);
  const held = draw(phoneParts.MessageGif, { ...props, playing: false });
  const hint = (root: ReactTestInstance) =>
    root.findByType(Pressable).props.accessibilityHint;
  expect(hint(phone)).not.toBe(hint(held));
});

describe.each(Object.entries(messageFileStates))("%s", (_, state) => {
  it("looks and reads alike, and opens where there is one", () => {
    const onOpen = vi.fn();
    const web = draw(webParts.MessageFile, { ...state, href: "/file" });
    const phone = draw(phoneParts.MessageFile, { ...state, onOpen });
    alike(web, phone);
    const says = [state.name, state.size].filter(Boolean);
    expect(words(web)).toEqual(says);
    expect(words(phone)).toEqual(says);
    const links = web.findAllByType("a");
    expect(links).toHaveLength(state.name ? 1 : 0);
    if (!state.name) return;
    expect(links[0]!.props).toMatchObject({
      href: "/file",
      download: state.name,
    });
    phone.findByType(Pressable).props.onPress();
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("is a button on web too where a press opens it in Frapp", () => {
    const onOpen = vi.fn();
    const web = draw(webParts.MessageFile, { ...state, onOpen });
    alike(web, draw(phoneParts.MessageFile, { ...state, onOpen }));
    expect(web.findAllByType("a")).toHaveLength(0);
    const buttons = web.findAllByType("button");
    expect(buttons).toHaveLength(state.name ? 1 : 0);
    buttons[0]?.props.onClick();
    expect(onOpen).toHaveBeenCalledTimes(buttons.length);
  });
});

describe.each([false, true])(
  "with the viewer's own on the right: %s",
  (own) => {
    it("sits on the same side on both", () => {
      const children = createElement("i");
      alike(
        draw(webParts.MessagePhotos, { own, children }),
        draw(phoneParts.MessagePhotos, { own, children }),
      );
      alike(
        draw(webParts.FilesFailed, { own, count: 2 }),
        draw(phoneParts.FilesFailed, { own, count: 2 }),
      );
      const file = { ...messageFileStates["a file"]!, own };
      alike(
        draw(webParts.MessageFile, file),
        draw(phoneParts.MessageFile, file),
      );
      const gif = {
        ...messageGifStates["a GIF"]!,
        own,
        onToggle: vi.fn(),
        children,
      };
      const { alignSelf } = styleOnPhone(
        messageFilesLook,
        draw(phoneParts.MessageGif, gif),
        "photo",
      );
      expect(alignSelf).toBe(own ? "flex-end" : "flex-start");
      expect(
        draw(webParts.MessageGif, gif)
          .findByType("div")
          .props.className.includes("--side-own"),
      ).toBe(own);
    });
  },
);

it("is out of a screen reader's way on the phone while it is read", () => {
  const children = createElement("i");
  const phone = (waiting: boolean) =>
    draw(phoneParts.MessageFiles, { waiting, children }).findAll(
      ({ props }) => props.accessibilityElementsHidden === true,
    ).length > 0;
  expect(phone(true)).toBe(true);
  expect(phone(false)).toBe(false);
});

it.each([false, true])("dims while sending (%s), on both", (sending) => {
  const files = { sending, children: createElement("i") };
  const web = draw(webParts.MessageFiles, files);
  const phone = draw(phoneParts.MessageFiles, files);
  const { onWeb, onPhone } = drawnAlike(messageFilesLook, web, phone);
  expect(onWeb).toEqual(onPhone);
  const dimmed = styleOnPhone(messageFilesLook, phone, "all").opacity;
  expect(dimmed !== undefined).toBe(sending);
});
