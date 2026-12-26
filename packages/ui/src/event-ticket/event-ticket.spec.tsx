import { createElement, type ReactNode } from "react";
import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { paper, ticket } from "@repo/theme/paper";
import { size } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { eventTicketLook } from "./event-ticket.look";
import { wide } from "./event-ticket.model";
import { EventTicket as PhoneTicket } from "./event-ticket.phone";
import { eventTicketStates } from "./event-ticket.states";
import { EventTicket as WebTicket } from "./event-ticket.web";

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

  it("has every other word readable on both ends of its sheet", () => {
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
      for (const side of [paper.sheet, paper.sheetEnd])
        expect(
          contrastRatio(
            parseHex(seen(full, part).color as string)!,
            parseHex(side)!,
          ),
          part,
        ).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it("keeps its name clear of the picture, and of the menu beside it", () => {
    const room = (props: Partial<typeof COMING>) =>
      seen(props, "end").paddingRight as number;
    expect(room({})).toBe(size.ticketEndPictureRoom);
    expect(room({ picture: null })).toBeLessThan(room({}));
    expect(room({ picture: null, menu: undefined })).toBeLessThan(
      room({ picture: null }),
    );
    expect(seen({}, "picture").right).toBeGreaterThan(
      seen({ menu: undefined }, "picture").right as number,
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
