import { look } from "../look/look";

/**
 * A message's bubble. Its corners are round, except on the speaker's side
 * toward another of the same stack.
 */
export const bubbleLook = look({
  name: "bubble",
  variants: {
    side: ["own", "theirs"],
    above: ["own", "theirs"],
    below: ["own", "theirs"],
    under: ["chips"],
    state: ["sending"],
  },
  parts: {
    frame: {
      base: {
        paddingTop: 1.5,
        paddingBottom: 1.5,
        paddingLeft: 3,
        paddingRight: 3,
        borderRadius: "bubble",
      },
      when: {
        side: {
          own: { backgroundColor: "accent.primary" },
          theirs: {
            backgroundColor: "raised",
            // Raised on the page is about 1.1:1, too faint for an edge.
            borderWidth: "hair",
            borderColor: "line",
          },
        },
        above: {
          own: { borderTopRightRadius: "bubbleTucked" },
          theirs: { borderTopLeftRadius: "bubbleTucked" },
        },
        below: {
          own: { borderBottomRightRadius: "bubbleTucked" },
          theirs: { borderBottomLeftRadius: "bubbleTucked" },
        },
        // Room for the reactions that ride its lower corner.
        under: { chips: { paddingBottom: 3.5 } },
        state: { sending: { opacity: "inFlight" } },
      },
    },
  },
});
export type BubbleLook = typeof bubbleLook;
