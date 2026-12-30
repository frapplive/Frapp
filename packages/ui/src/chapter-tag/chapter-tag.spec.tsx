import { paper, plateOf, UNCOLORED } from "@repo/theme/paper";
import { Text } from "react-native";
import { describe, expect, it } from "vitest";
import {
  draw,
  drawnAlike,
  said,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { chapterTagLook } from "./chapter-tag.look";
import { ChapterTag as PhoneTag } from "./chapter-tag.phone";
import { chapterTagStates } from "./chapter-tag.states";
import { ChapterTag as WebTag } from "./chapter-tag.web";

const webFills = (tag: ReturnType<typeof draw>) =>
  tag.findAll(({ props }) => props.style).map(({ props }) => props.style);
const phoneFill = (tag: ReturnType<typeof draw>, part: string) =>
  styleOnPhone(chapterTagLook, tag, part).backgroundColor;

describe.each(Object.entries(chapterTagStates))("%s", (_, state) => {
  const { props, draws } = state;
  const { stub, near } = plateOf(props.chapter.color ?? UNCOLORED);

  it("looks alike on both, bright under the letters and dark after", () => {
    const web = draw(WebTag, props);
    const phone = draw(PhoneTag, props);
    const { onWeb, onPhone } = drawnAlike(chapterTagLook, web, phone);
    expect(onWeb.map(([part]) => part)).toEqual(draws);
    expect(onWeb).toEqual(onPhone);
    expect(webFills(web)).toEqual([
      { backgroundColor: near },
      { backgroundColor: stub },
    ]);
    expect(phoneFill(phone, "frame")).toBe(near);
    expect(phoneFill(phone, "stub")).toBe(stub);
  });

  it("is read as the role and the chapter's whole name", () => {
    const spoken = props.role
      ? `${props.role}, ${props.chapter.name}`
      : props.chapter.name;
    const web = draw(WebTag, props);
    expect(said(web.findByProps({ className: "fr:sr-only" }))).toBe(spoken);
    const drawn = words(draw(PhoneTag, props));
    // What is drawn is hidden from it, or it would hear the letters too.
    expect(
      web
        .findAllByProps({ "aria-hidden": "true" })
        .filter(({ type }) => typeof type === "string")
        .map(said),
    ).toEqual(drawn);
    expect(
      draw(PhoneTag, props).findAllByProps({ accessibilityLabel: spoken }),
    ).not.toHaveLength(0);
  });

  it("is only words where it stands in a line of them", () => {
    const line = draw(PhoneTag, { ...props, inline: true });
    const runs = line.findAllByType(Text);
    expect(runs.map((run) => said(run).trim())).toEqual(
      words(draw(PhoneTag, props)),
    );
    expect(phoneFill(line, "letters")).toBe(stub);
    if (props.role) expect(phoneFill(line, "role")).toBe(near);
  });
});

it("reads its letters on a bright color and a dark one", () => {
  const letters = (color: string) =>
    styleOnPhone(
      chapterTagLook,
      draw(PhoneTag, { chapter: { name: "Beta", mark_text: null, color } }),
      "letters",
    ).color;
  expect(letters("#f2c230")).toBe(paper.ink);
  expect(letters("#5a1024")).toBe(paper.inkLight);
});
