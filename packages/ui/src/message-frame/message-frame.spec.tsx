import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, styleOnPhone } from "../../testing/parts";
import { messageFrameLook } from "./message-frame.look";
import { framePicks, type MessageFrameProps } from "./message-frame.model";
import {
  MessageFrame as PhoneFrame,
  MessageLead as PhoneLead,
  MessageShape as PhoneShape,
  QuotedMessage as PhoneQuoted,
} from "./message-frame.phone";
import { messageFrameStates } from "./message-frame.states";
import {
  MessageFrame as WebFrame,
  MessageLead as WebLead,
  MessageShape as WebShape,
  QuotedMessage as WebQuoted,
} from "./message-frame.web";

const { anchors, keep } = vi.hoisted(() => {
  const anchors: { from: number; to: number }[] = [];
  const keep = (at: { from: number; to: number }) => {
    anchors.push(at);
    return null;
  };
  return { anchors, keep };
});
vi.mock("../reply-quote/reply-quote.web", () => ({ ReplyLine: keep }));
vi.mock("../reply-quote/reply-quote.phone", () => ({ ReplyLine: keep }));

/** What a finger's screen takes of a row that a pointer's never does. */
const apart = (state: MessageFrameProps) =>
  Object.fromEntries(
    Object.entries(framePicks(state, "touch")).filter(([, pick]) => pick),
  ) as Record<string, string>;

describe.each(Object.entries(messageFrameStates))("%s", (_, state) => {
  it("looks alike on both, but for each platform's own insets", () => {
    const { onWeb, onPhone } = drawnAlike(
      messageFrameLook,
      draw(WebFrame, { ...state, children: null }),
      draw(PhoneFrame, { ...state, children: null }),
      undefined,
      apart(state),
    );
    expect(onWeb).toEqual(onPhone);
  });

  it("holds the room for what leads it, which Compact has on web alone", () => {
    const web = draw(WebLead, state);
    expect(web.findAllByType("span")).toHaveLength(1);
    const phone = draw(PhoneLead, state).findAll(
      (node) => node.props.testID === "message-frame.lead",
    );
    expect(phone.length > 0).toBe(state.density !== "compact");
  });
});

const rowOf = (state: MessageFrameProps) =>
  styleOnPhone(
    messageFrameLook,
    draw(PhoneFrame, { ...state, children: null }),
    "row",
  );

it("takes a mention's bar out of the row's inset, so nothing in it moves", () => {
  const plain = rowOf({ density: "cozy" });
  const pinged = rowOf({ density: "cozy", pinged: true });
  expect(Number(pinged.paddingLeft) + Number(pinged.borderLeftWidth)).toBe(
    plain.paddingLeft,
  );
});

it("keeps a mention's tint under a jump, and a jump's under an open menu", () => {
  const all = { density: "cozy", pinged: true, lit: true, held: true } as const;
  expect(framePicks(all, "touch").fill).toBeUndefined();
  expect(framePicks({ ...all, pinged: false }, "touch").fill).toBe("jump");
});

it.each([
  ["web", WebQuoted],
  ["the phone", PhoneQuoted],
] as const)(
  "draws a reply's line from the face into its words on %s",
  (_, Quoted) => {
    const quote = { author: null, text: "Who has the keys?", quiet: false };
    const anchorOf = (density: "cozy" | "compact") => {
      anchors.length = 0;
      draw(Quoted as typeof WebQuoted, {
        density,
        quote: quote as never,
        children: null,
      });
      return anchors[0]!;
    };
    const [cozy, compact] = [anchorOf("cozy"), anchorOf("compact")];
    expect(cozy.from).toBeGreaterThan(0);
    expect(cozy.to).toBeGreaterThan(cozy.from);
    expect(compact.to).toBeGreaterThan(compact.from);
  },
);

it("keeps a loading shape silent and still", () => {
  const web = draw(WebShape, { density: "cozy", children: null }).findByType(
    "div",
  );
  expect(web.props["aria-hidden"]).toBe("true");
  expect(web.props.className).not.toContain("hover");
  const row = styleOnPhone(
    messageFrameLook,
    draw(PhoneShape, { density: "cozy", children: null }),
    "row",
  );
  expect(row).toEqual(rowOf({ density: "cozy", startsRun: true }));
});
