import { createElement } from "react";
import { Pressable, StyleSheet } from "react-native";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
import { PlayMark as PhonePlay } from "../play-mark/play-mark.phone";
import { PlayMark as WebPlay } from "../play-mark/play-mark.web";
import { linkCardLook } from "./link-card.look";
import { videoShape } from "./link-card.model";
import { LinkCard as PhoneCard } from "./link-card.phone";
import { linkCardStates } from "./link-card.states";
import { LinkCard as WebCard } from "./link-card.web";

const drawing = createElement("picture");
const PICTURES = { there: drawing, coming: null, none: undefined };
const href = "https://campusnews.example/homecoming";

describe.each(Object.entries(linkCardStates))("%s", (_, state) => {
  const both = (over: Partial<(typeof state)["props"]> = {}) => {
    const onOpen = vi.fn();
    const props = {
      ...state.props,
      ...over,
      picture: PICTURES[state.picture],
    };
    return {
      onOpen,
      web: draw(WebCard, { ...props, href }),
      phone: draw(PhoneCard, { ...props, onOpen }),
    };
  };

  it("says the same on both, down to the picture", () => {
    const { web, phone } = both();
    const { site, title, about, video } = state.props;
    const says = [site, title, about].filter(Boolean);
    expect(words(web)).toEqual(says);
    expect(words(phone)).toEqual(says);
    const parts = [
      "frame",
      "site",
      ...(title ? ["title"] : []),
      ...(about ? ["about"] : []),
      ...(video || state.picture !== "none" ? ["picture"] : []),
    ];
    expect(partsOnWeb(linkCardLook, web)).toEqual(parts);
    // What opens the link stands beside the player on the phone.
    expect(partsOnPhone(linkCardLook, phone)).toEqual(
      video ? ["frame", "words", ...parts.slice(1)] : parts,
    );
    const at = state.picture === "there" ? 1 : 0;
    expect(web.findAllByType("picture" as never)).toHaveLength(at);
    expect(phone.findAllByType("picture" as never)).toHaveLength(at);
  });

  it("opens the link, its title on web and its words on the phone", () => {
    const { web, phone, onOpen } = both();
    for (const link of web.findAllByType("a")) {
      expect(link.props).toMatchObject({
        href,
        target: "_blank",
        rel: "noopener noreferrer",
      });
    }
    const link = phone.findByProps({ accessibilityRole: "link" });
    link.props.onPress();
    expect(onOpen).toHaveBeenCalledOnce();
    expect(link.props.accessibilityLabel).toContain(state.props.site);
    const { opacity } = StyleSheet.flatten(link.props.style({ pressed: true }));
    expect(opacity).toBeLessThan(1);
  });

  it("plays its video in place, and nothing before the press", () => {
    const { video } = state.props;
    const { web, phone } = both();
    const plays = video ? 1 : 0;
    expect(web.findAllByType(WebPlay)).toHaveLength(plays);
    expect(phone.findAllByType(PhonePlay)).toHaveLength(plays);
    if (!video) return;
    const onPlay = vi.fn();
    const waiting = both({ video: { ...video, onPlay } });
    const button = waiting.web.findByType("button").props;
    expect(button["aria-label"]).toBe(video.says);
    expect(button.style).toEqual(videoShape(video.portrait));
    button.onClick();
    waiting.phone
      .findAllByType(Pressable)
      .find(({ props }) => props.accessibilityLabel === video.says)!
      .props.onPress();
    expect(onPlay).toHaveBeenCalledTimes(2);
    const player = createElement("iframe");
    const playing = both({ video: { ...video, player } });
    expect(playing.web.findAllByType("button")).toHaveLength(0);
    expect(playing.web.findAllByType("iframe")).toHaveLength(1);
    const claims = playing.phone.findAll(
      ({ props }) => props.onStartShouldSetResponder?.() === true,
    );
    expect(claims).not.toHaveLength(0);
  });
});

it("looks alike on both", () => {
  const { props } = linkCardStates["a page without a picture"]!;
  const { onWeb, onPhone } = drawnAlike(
    linkCardLook,
    draw(WebCard, { ...props, href }),
    draw(PhoneCard, { ...props, onOpen: vi.fn() }),
  );
  expect(onWeb).toEqual(onPhone);
});
