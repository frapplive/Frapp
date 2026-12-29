import { plateOf } from "@repo/theme/paper";
import { color, faceTint, opacity, timing } from "@repo/theme/tokens";
import { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { faceLook } from "./face.look";
import { Face as PhoneFace } from "./face.phone";
import { faceStates } from "./face.states";
import { Face as WebFace } from "./face.web";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const wait = () =>
  act(() => {
    vi.advanceTimersByTime(timing.photoSlow);
  });
const maya = { name: "Maya Kim", tint: faceTint[1] };

describe.each(Object.entries(faceStates))("%s", (_, { props, draws }) => {
  it("draws its parts on both, in one look", () => {
    const web = draw(WebFace, { ...props, tint: null });
    const phone = draw(PhoneFace, { ...props, tint: null });
    expect(partsOnWeb(faceLook, web)).toEqual(draws);
    expect(partsOnPhone(faceLook, phone)).toEqual(draws);
    const { onWeb, onPhone } = drawnAlike(faceLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(words(web)).toEqual(words(phone));
  });
});

const onWeb = (root: ReactTestInstance, part: string) =>
  root.find(({ props: { className } }) =>
    String(className ?? "")
      .split(" ")
      .includes(`ui-face-${part}`),
  );

describe("a person's tint", () => {
  it("fills the face and inks the letters", () => {
    const web = draw(WebFace, maya);
    expect(onWeb(web, "frame").props.style.backgroundColor).toBe(
      maya.tint.fill,
    );
    expect(onWeb(web, "letters").props.style.color).toBe(maya.tint.text);
    const phone = draw(PhoneFace, maya);
    expect(styleOnPhone(faceLook, phone, "frame").backgroundColor).toBe(
      maya.tint.fill,
    );
    expect(styleOnPhone(faceLook, phone, "letters").color).toBe(maya.tint.text);
  });

  it("inks a symbol, unless the symbol has a color of its own", () => {
    const inkOn = (props: object) => {
      const phone = draw(PhoneFace, { ...maya, symbol: "person", ...props });
      return phone.findByType("Path" as never).props.stroke;
    };
    expect(inkOn({})).toBe(maya.tint.text);
    expect(inkOn({ symbolTint: "#ff0000" })).toBe("#ff0000");
    expect(inkOn({ tint: null })).toBe(color.textMuted);
  });

  it("fades with someone away, and their letters don't", () => {
    const away = { ...maya, away: "Idle" };
    const web = draw(WebFace, away);
    expect(onWeb(web, "frame").props["aria-label"]).toBe("Maya Kim, Idle");
    expect(onWeb(web, "frame").props.style.backgroundColor).toBeUndefined();
    expect(onWeb(web, "fill").props.style.backgroundColor).toBe(maya.tint.fill);
    // Laid over the fill, not under its fade.
    expect(onWeb(web, "letters").props.className).toContain("fr:relative");
    const phone = draw(PhoneFace, away);
    const styleOf = (part: string) => styleOnPhone(faceLook, phone, part);
    expect(styleOf("frame").backgroundColor).toBeUndefined();
    expect(styleOf("frame").opacity).toBeUndefined();
    expect(styleOf("fill")).toMatchObject({
      backgroundColor: maya.tint.fill,
      opacity: opacity.away,
    });
    expect(styleOf("letters").opacity).toBeUndefined();
  });
});

describe.each([
  ["web", (props: object) => draw(WebFace, { ...maya, ...props })],
  ["the phone", (props: object) => draw(PhoneFace, { ...maya, ...props })],
])("a photo on %s", (_, drawn) => {
  const photoOf = (root: ReactTestInstance) =>
    root.findAll(
      ({ type, props }) => typeof type === "string" && "onError" in props,
    )[0];

  it("shows alone when it comes at once", () => {
    const root = drawn({ src: "https://photos.test/1" });
    act(() => photoOf(root)!.props.onLoad());
    wait();
    expect(words(root)).toEqual([]);
  });

  it("has the letters stand in while it is slow, and takes their place", () => {
    const root = drawn({ src: "https://photos.test/1" });
    expect(words(root)).toEqual([]);
    wait();
    expect(words(root)).toEqual(["MK"]);
    act(() => photoOf(root)!.props.onLoad());
    expect(words(root)).toEqual([]);
  });

  it("gives way to the letters when it can't be read", () => {
    const root = drawn({ src: "https://photos.test/1" });
    act(() => photoOf(root)!.props.onError());
    expect(photoOf(root)).toBeUndefined();
    expect(words(root)).toEqual(["MK"]);
  });
});

it("draws the badge outside the face's clip, unread", () => {
  const web = draw(WebFace, { ...maya, badge: "@" });
  const badge = onWeb(web, "badge");
  expect(badge.props["aria-hidden"]).toBe("true");
  expect(badge.parent).toBe(onWeb(web, "frame").parent);
});

const delta = { name: "Delta Nu Rho", mark_text: "ΔΝΡ", color: "#2f8f5b" };

it.each([
  ["badge", { badge: "@" }],
  ["chapter", { chapter: delta }],
])("rings the %s in what the face stands on", (part, worn) => {
  const ring = (on?: "float") =>
    styleOnPhone(faceLook, draw(PhoneFace, { ...maya, ...worn, on }), part)
      .borderColor;
  expect(ring()).toBe(color.pane);
  expect(ring("float")).toBe(color.float);
});

it("wears a chapter's letters on its color, in place of a badge and unread", () => {
  const props = { ...maya, badge: "@", chapter: delta };
  const { stub } = plateOf(delta.color);
  const web = draw(WebFace, props);
  const phone = draw(PhoneFace, props);
  expect(words(web)).toEqual(["MK", "ΔΝΡ"]);
  expect(words(phone)).toEqual(["MK", "ΔΝΡ"]);
  expect(onWeb(web, "chapter").props).toMatchObject({
    "aria-hidden": "true",
    style: { backgroundColor: stub },
  });
  expect(styleOnPhone(faceLook, phone, "chapter").backgroundColor).toBe(stub);
  expect(onWeb(web, "frame").props["aria-label"]).toBe("Maya Kim");
});

it.each([
  ["tiny", "small"],
  ["small", "small"],
  ["base", "small"],
  ["medium", "regular"],
  ["large", "regular"],
] as const)("draws a %s face's symbol %s", (size, symbolSize) => {
  const props = { ...maya, symbol: "folder", size } as const;
  const web = draw(WebFace, props).findByType(WebSymbol);
  const phone = draw(PhoneFace, props).findByType(PhoneSymbol);
  expect(web.props.size).toBe(symbolSize);
  expect(phone.props.size).toBe(symbolSize);
});

it("draws a round thing's symbol regular at the size a row has", () => {
  const props = { name: null, shape: "notice", symbol: "school" } as const;
  expect(draw(WebFace, props).findByType(WebSymbol).props.size).toBe("regular");
  expect(draw(PhoneFace, props).findByType(PhoneSymbol).props.size).toBe(
    "regular",
  );
});
