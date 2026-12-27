import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { tallyLook } from "./tally.look";
import { Tally as PhoneTally, TallyTile as PhoneTile } from "./tally.phone";
import { tallyStates, tallyTileStates } from "./tally.states";
import { Tally as WebTally, TallyTile as WebTile } from "./tally.web";

/** Drawn on both, with the same parts and words, and said whole to a reader. */
function drawsTheSame<P extends { spoken: string }>(
  states: Record<string, { props: P; draws: string[] }>,
  Web: ComponentType<P>,
  Phone: ComponentType<P>,
) {
  describe.each(Object.entries(states))("%s", (_, { props, draws }) => {
    it("draws the same parts and words on both", () => {
      const web = draw(Web, props);
      const phone = draw(Phone, props);
      expect(partsOnWeb(tallyLook, web)).toEqual(draws);
      expect(partsOnPhone(tallyLook, phone)).toEqual(draws);
      expect(words(phone)).toEqual(words(web));
    });

    it("is said as one line", () => {
      const heard = (root: ReturnType<typeof draw>, key: string) =>
        root.findAll(
          ({ type, props: at }) =>
            typeof type === "string" && at[key] === props.spoken,
        );
      expect(heard(draw(Web, props), "aria-label")).toHaveLength(1);
      expect(
        draw(Phone, props).findAll(
          ({ props: at }) => at.accessibilityLabel === props.spoken,
        ),
      ).not.toHaveLength(0);
    });
  });
}

drawsTheSame(tallyStates, WebTally, PhoneTally);
drawsTheSame(tallyTileStates, WebTile, PhoneTile);
