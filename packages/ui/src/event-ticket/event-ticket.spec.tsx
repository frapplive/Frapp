import { createElement, type ReactNode } from "react";
import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { paper, ticket } from "@repo/theme/paper";
import { size } from "@repo/theme/phone";
import { Dimensions } from "react-native";
import { beforeEach, describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { paperChipLook } from "../paper-chip/paper-chip.look";
import { eventTicketLook } from "./event-ticket.look";
import { wide } from "./event-ticket.model";
import { EventTicket as PhoneTicket } from "./event-ticket.phone";
import { eventTicketStates } from "./event-ticket.states";
import { EventTicket as WebTicket } from "./event-ticket.web";

/** A phone's window that wide, which a test runner has none of. */
const windowOf = (width: number, fontScale = 1) =>
  Dimensions.set({ window: { width, height: 852, scale: 3, fontScale } });
beforeEach(() => windowOf(393));

const sorted = (all: unknown[]) => [...all].sort();

describe.each(Object.entries(eventTicketStates))(
  "%s",
  (_, { props, draws }) => {
    it("draws its parts on web", () => {
      expect(partsOnWeb(eventTicketLook, draw(WebTicket, props))).toEqual(
        draws,
      );
    });

    it("draws its parts on the phone", () => {
      expect(partsOnPhone(eventTicketLook, draw(PhoneTicket, props))).toEqual(
        draws,
      );
    });

    it("says the same words on both", () => {
      expect(sorted(words(draw(PhoneTicket, props)))).toEqual(
        sorted(words(draw(WebTicket, props))),
      );
    });
  },
);

const COMING = eventTicketStates["an event coming up"]!.props;
const seen = (
  props: Partial<typeof COMING>,
  part: keyof typeof eventTicketLook.parts,
) =>
  styleOnPhone(
    eventTicketLook,
    draw(PhoneTicket, { ...COMING, ...props }),
    part,
  );

describe("what an opened ticket looks like", () => {
  it("has its name on its type's color, readable on every one", () => {
    expect(seen({}, "end").backgroundColor).toBe(ticket.amber.stub);
    for (const { stub } of Object.values(ticket))
      expect(
        contrastRatio(parseHex(paper.ink)!, parseHex(stub)!),
      ).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it("has every other word readable on every type's color in the dark", () => {
    const full = {
      ...COMING,
      count: { words: "14 of 23 here" },
      mark: "Recording",
      foot: "Minutes posted",
    };
    for (const part of [
      ...(["day", "time", "place", "countWords"] as const),
      ...(["markWord", "about", "footWords"] as const),
    ])
      for (const { near } of Object.values(ticket))
        expect(
          contrastRatio(
            parseHex(seen(full, part).color as string)!,
            parseHex(near)!,
          ),
          part,
        ).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it("keeps its name clear of the picture, and of the menu beside it", () => {
    const room = (props: Partial<typeof COMING>) =>
      seen(props, "end").paddingRight as number;
    const picture = seen({}, "picture");
    expect(room({})).toBeGreaterThan(
      (picture.right as number) + (picture.width as number),
    );
    expect(room({ menu: undefined })).toBe(size.ticketEndPictureRoom);
    expect(room({ menu: undefined })).toBeLessThan(room({}));
    expect(room({ picture: null })).toBeLessThan(room({}));
    expect(room({ picture: null, menu: undefined })).toBeLessThan(
      room({ picture: null }),
    );
    expect(seen({}, "picture").right).toBeGreaterThan(
      seen({ menu: undefined }, "picture").right as number,
    );
  });

  it("leaves the picture out where a word of the name wouldn't fit beside it", () => {
    const parts = () =>
      partsOnPhone(eventTicketLook, draw(PhoneTicket, COMING));
    expect(parts()).toContain("picture");
    for (const [width, fontScale] of [
      [320, 1],
      [393, 1.5],
    ] as const) {
      windowOf(width, fontScale);
      expect(parts()).not.toContain("picture");
      expect(seen({ menu: undefined }, "end").paddingRight).toBe(16);
    }
  });

  it("gives a name still to write ink that reads on every type's color", () => {
    for (const { stub } of Object.values(ticket))
      expect(
        contrastRatio(parseHex(paper.inkMuted)!, parseHex(stub)!),
      ).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it("holds the room its foot and its count take, so nothing under them moves", () => {
    const coming = { ...COMING, foot: "coming" };
    expect(seen(coming, "hold").height).toBe(
      2 * (seen({ foot: "Minutes posted" }, "footWords").lineHeight as number),
    );
    expect(eventTicketLook.parts.holdPill.base.height).toBe(
      paperChipLook.parts.frame.when?.size?.small?.minHeight,
    );
    expect(
      seen({ count: "coming" }, "countLine").minHeight,
    ).toBeGreaterThanOrEqual(
      seen({ count: { words: "14 of 23 here" } }, "countWords")
        .lineHeight as number,
    );
  });

  it("puts a caller's press around when it is, and nothing else", () => {
    const props = {
      ...COMING,
      around: { when: (it: ReactNode) => createElement("nav", {}, it) },
    };
    for (const drawn of [draw(PhoneTicket, props), draw(WebTicket, props)]) {
      const presses = drawn.findAllByType("nav" as never);
      expect(presses).toHaveLength(1);
      expect(words(presses[0]!)).toEqual([COMING.day, COMING.time]);
    }
  });

  it("hands a field written on it the look of the words it stands for", () => {
    const worn: unknown[] = [];
    const props = {
      color: "plain",
      writing: true,
      name: (at: unknown) => {
        worn.push(at);
        return null;
      },
    } as const;
    draw(WebTicket, props);
    draw(PhoneTicket, props);
    expect(worn[0]).toContain("ui-event-ticket-name");
    expect(worn[1]).toMatchObject({ testID: "event-ticket.name" });
  });
});

it("never fills its count past either end", () => {
  expect([wide(-1), wide(0.5), wide(2)]).toEqual(["0%", "50%", "100%"]);
});
