import { accent } from "@repo/theme/phone";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, said } from "../../testing/parts";
import { upvoteLook } from "./upvote.look";
import {
  UpvoteButton as PhoneButton,
  UpvoteTile as PhoneTile,
} from "./upvote.phone";
import { upvoteStates } from "./upvote.states";
import { UpvoteButton as WebButton, UpvoteTile as WebTile } from "./upvote.web";

vi.mock("../haptics/haptics.phone", () => ({ commitHaptic: vi.fn() }));
vi.mock("../hover-word/hover-word.web", () => ({
  HoverWord: ({ children }: { children: React.ReactNode }) => children,
}));

describe.each(Object.entries(upvoteStates))("%s", (_, state) => {
  it("looks alike on both, but for a finger's width", () => {
    const web = draw(WebTile, state);
    const phone = draw(PhoneTile, state);
    const { onWeb, onPhone } = drawnAlike(upvoteLook, web, phone, undefined, {
      by: "touch",
    });
    expect(onWeb).toEqual(onPhone);
    expect(said(phone)).toBe(said(web));
    expect(said(web)).toBe(state.count.toLocaleString("en-US"));
  });

  it("says how many, and whether yours is one of them", () => {
    const counted = `${said(draw(WebTile, state))} upvotes`;
    const web = draw(WebTile, state).findByType("button").props;
    expect(web["aria-label"]).toBe(`Upvote, ${counted}`);
    expect(web["aria-pressed"]).toBe(state.yours);
    const phone = draw(PhoneTile, state).findByType(Pressable).props;
    expect(phone.accessibilityLabel).toBe(
      `${state.yours ? "Your upvote" : "Upvote"}, ${counted}`,
    );
    expect(phone.accessibilityState).toEqual({ selected: state.yours });
  });

  it("has the same figure on the suggestion's own page", () => {
    const figure = state.count.toLocaleString("en-US");
    expect(said(draw(WebButton, state))).toContain(figure);
    expect(said(draw(PhoneButton, state))).toContain(figure);
  });
});

it("is the chapter's color once it is yours, and grey under a finger", () => {
  const { style } = draw(
    PhoneTile,
    upvoteStates["one of them is yours"]!,
  ).findByType(Pressable).props;
  const fill = (pressed: boolean) =>
    Object.assign({}, ...style({ pressed })).backgroundColor;
  expect(fill(false)).toBe(accent.subtleBg);
  expect(fill(true)).not.toBe(accent.subtleBg);
});
