import { size } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { EdgeTaken } from "../edge/edge.phone";
import { LinkButton as PhoneLink } from "../link-button/link-button.phone";
import { LinkButton as WebLink } from "../link-button/link-button.web";
import { SkeletonLine as PhoneBar } from "../skeleton/skeleton.phone";
import { SkeletonLine as WebBar } from "../skeleton/skeleton.web";
import { emptyLineLook } from "./empty-line.look";
import { EmptyLine as PhoneLine } from "./empty-line.phone";
import { emptyLineStates } from "./empty-line.states";
import { EmptyLine as WebLine } from "./empty-line.web";

describe.each(Object.entries(emptyLineStates))(
  "%s",
  (_, { props, draws, says }) => {
    it("draws its parts and its words, in one look on both", () => {
      const web = draw(WebLine, props);
      const phone = draw(PhoneLine, props);
      expect(partsOnWeb(emptyLineLook, web)).toEqual(draws);
      expect(partsOnPhone(emptyLineLook, phone)).toEqual(draws);
      const { onWeb, onPhone } = drawnAlike(emptyLineLook, web, phone);
      expect(onWeb).toEqual(onPhone);
      expect(words(web)).toEqual(says);
      expect(words(phone)).toEqual(says);
      const bars = props.line === null ? 1 : 0;
      expect(web.findAllByType(WebBar)).toHaveLength(bars);
      expect(phone.findAllByType(PhoneBar)).toHaveLength(bars);
    });
  },
);

it("offers the first action after its words", () => {
  const line = "No tasks yet.";
  const said = [line, "Give a task"];
  const web = <WebLink label="Give a task" />;
  const phone = <PhoneLink label="Give a task" onPress={() => {}} />;
  expect(words(draw(WebLine, { line, action: web }))).toEqual(said);
  expect(words(draw(PhoneLine, { line, action: phone }))).toEqual(said);
});

it("stands at a row's inset, and at none where a box has one", () => {
  const line = "Nobody yet";
  const inset = (taken: boolean) =>
    styleOnPhone(
      emptyLineLook,
      draw(EdgeTaken.Provider, {
        value: taken,
        children: <PhoneLine line={line} />,
      }),
      "frame",
    ).paddingHorizontal;
  expect(inset(false)).toBe(size.controlInset);
  expect(inset(true)).toBe(0);
  const at = (flush: boolean) =>
    draw(WebLine, { line, flush }).findAllByType("div")[0]!.props.className;
  expect(at(false)).toContain("px-control-inset");
  expect(at(true)).not.toContain("px-");
});
