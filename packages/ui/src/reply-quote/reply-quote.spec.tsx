import { italicFont, replyAnatomy } from "@repo/theme/phone";
import { Pressable, StyleSheet } from "react-native";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { Face as PhoneFace } from "../face/face.phone";
import { Face as WebFace } from "../face/face.web";
import { replyQuoteLook } from "./reply-quote.look";
import { replyQuoteSays } from "./reply-quote.model";
import {
  ReplyBubble as PhoneBubble,
  ReplyLine as PhoneLine,
} from "./reply-quote.phone";
import { replyQuoteStates } from "./reply-quote.states";
import {
  ReplyBubble as WebBubble,
  ReplyLine as WebLine,
} from "./reply-quote.web";

const ELBOW = { from: 20, to: 54 };
const drawings = {
  line: [WebLine, PhoneLine],
  bubble: [WebBubble, PhoneBubble],
};

describe.each(["line", "bubble"] as const)("as a %s", (as) => {
  describe.each(Object.entries(replyQuoteStates))(
    "%s",
    (_, { quote, shows, quiet, opens }) => {
      const both = () => {
        const onOpen = vi.fn();
        const [Web, Phone] = drawings[as];
        const props = { quote, onOpen, ...ELBOW };
        return { onOpen, web: draw(Web!, props), phone: draw(Phone!, props) };
      };

      it("says the same, in the same parts, on both", () => {
        const { web, phone } = both();
        const parts = [
          "frame",
          ...(as === "line" ? ["elbow"] : []),
          "quote",
          ...(shows.name ? ["name"] : []),
          "line",
        ];
        expect(partsOnWeb(replyQuoteLook, web)).toEqual(parts);
        expect(partsOnPhone(replyQuoteLook, phone)).toEqual(parts);
        const says = [...(shows.name ? [shows.name] : []), shows.text];
        expect(words(web)).toEqual(says);
        expect(words(phone)).toEqual(says);
        const faces = shows.name ? 1 : 0;
        expect(web.findAllByType(WebFace)).toHaveLength(faces);
        expect(phone.findAllByType(PhoneFace)).toHaveLength(faces);
      });

      it("goes to the original where there is one to go to", () => {
        const { web, phone, onOpen } = both();
        const press = phone.findByType(Pressable).props;
        expect(press.disabled).toBe(!opens);
        const buttons = web.findAllByType("button");
        expect(buttons).toHaveLength(opens ? 1 : 0);
        if (!opens) return;
        expect(buttons[0]!.props["aria-label"]).toBe(replyQuoteSays(quote));
        buttons[0]!.props.onClick();
        press.onPress();
        expect(onOpen).toHaveBeenCalledTimes(2);
      });

      it("leans where its words are about the message, not its own", () => {
        const { web, phone } = both();
        const line = web.findAll(({ props: { className } }) =>
          String(className).startsWith("ui-reply-quote-line"),
        )[0]!.props.className;
        expect(line.includes("fr:italic")).toBe(quiet);
        const { fontFamily } = styleOnPhone(replyQuoteLook, phone, "line");
        expect(fontFamily === italicFont.regular).toBe(quiet);
      });
    },
  );
});

it("looks alike on both, but for quiet words, which the phone's wash needs brighter", () => {
  const { quote } = replyQuoteStates.words!;
  const props = { quote, ...ELBOW };
  const line = drawnAlike(
    replyQuoteLook,
    draw(WebLine, props),
    draw(PhoneLine, props),
  );
  const plain = ([part]: [string, unknown] | (string | object)[]) =>
    // The author's own color, the ink a line takes from its quote and where
    // the elbow runs are the drawing's.
    !["name", "line", "elbow"].includes(part as string);
  expect(line.onWeb.filter(plain)).toEqual(line.onPhone.filter(plain));
});

it("draws the author in their role's color, and reaches a finger's height upward", () => {
  const { quote } = replyQuoteStates.words!;
  const props = { quote, onOpen: vi.fn(), ...ELBOW };
  const web = draw(WebLine, props);
  const phone = draw(PhoneLine, props);
  const { roleColor } = quote.author!;
  expect(
    web.findAll(({ props: { style } }) => style?.color === roleColor),
  ).not.toHaveLength(0);
  expect(styleOnPhone(replyQuoteLook, phone, "name").color).toBe(roleColor);
  const { hitSlop, style } = phone.findByType(Pressable).props;
  expect(hitSlop).toMatchObject({ top: 24, bottom: 0 });
  expect(StyleSheet.flatten(style({ pressed: true })).opacity).toBeLessThan(1);
});

it("is as tall, as far over its row and as thick as its elbow is placed for", () => {
  const phone = draw(PhoneLine, {
    quote: replyQuoteStates.words!.quote,
    onOpen: vi.fn(),
    ...ELBOW,
  });
  const { line, below, stroke } = replyAnatomy;
  expect(styleOnPhone(replyQuoteLook, phone, "frame")).toMatchObject({
    height: line,
    marginBottom: below,
  });
  expect(styleOnPhone(replyQuoteLook, phone, "elbow")).toMatchObject({
    borderLeftWidth: stroke,
    borderTopWidth: stroke,
  });
});
