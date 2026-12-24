/**
 * The chapter the first screen shows in use (#8311), the same on web and the
 * phone: a channel with a message, a meeting, a finished task and someone
 * typing, arriving one after another. It stands where a house and a slogan
 * stood (Paul, 2026-12-19: "No branding. Nothing special", then "We could
 * show frapp in use").
 *
 * Everyone and everything in it is made up, from the TV show Greek, never a
 * real chapter or member (Paul, 2026-12-19: "Default chapter should not be
 * mine or any real one"). It is a picture: nothing in it can be pressed, and
 * a screen reader hears `label` in its place.
 */
export const FIRST_SCREEN_SCENE = {
  label: "A chapter using Frapp: a message, a meeting and a finished task.",
  chapter: "Kappa Tau Gamma",
  channel: "general",
  posts: [
    {
      from: "Cappie",
      at: "7:02 PM",
      words: "Chapter at 8. Beaver has the grill.",
      card: {
        kind: "event",
        type: "Event · Chapter",
        title: "Chapter meeting",
        line: "Sunday, 8:00 PM · Kappa Tau house",
        going: ["Rusty", "Beaver", "Heath"],
        count: "38 going",
        answer: "Going",
      },
    },
    {
      from: "Rusty",
      at: "7:05 PM",
      words: "Formal venue is booked.",
      card: {
        kind: "task",
        type: "Task",
        title: "Book the formal venue",
        line: "Done · 15 points",
      },
    },
    { from: "Beaver", at: "7:06 PM", words: "Grill is lit.", card: null },
  ],
  typing: "Heath",
  /**
   * Whose face takes which of the six `faceTint` slots, so a person keeps one
   * colour through the picture and the two apps agree.
   */
  tint: { Cappie: 3, Rusty: 0, Beaver: 2, Heath: 4 },
} as const;

export type FirstScreenPost = (typeof FIRST_SCREEN_SCENE.posts)[number];
export type FirstScreenPerson = keyof typeof FIRST_SCREEN_SCENE.tint;

/**
 * When each part of the picture arrives, in milliseconds from the screen
 * opening: the channel is there at once, then each post, then the typing
 * row. With Reduce Motion everything is there from the start.
 */
export const FIRST_SCREEN_ARRIVAL = {
  first: 300,
  between: 800,
} as const;

/** The wait before part `index` of the picture arrives (posts, then typing). */
export function firstScreenArrival(index: number): number {
  return FIRST_SCREEN_ARRIVAL.first + index * FIRST_SCREEN_ARRIVAL.between;
}
