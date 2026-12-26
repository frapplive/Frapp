export type BoxState = "open" | "done";
export type BoxProps = {
  /** `free` is dashed: nobody's yet, so there is nothing to tick. */
  state: BoxState | "free";
  size?: "small";
  /** On dark paper. */
  on?: "dark";
};

export const DRAWN = {
  view: "0 0 28 28",
  line: "M5.4 3.6C11 2.6 18 2.7 23.3 3.7C25 9.6 25.2 17.6 24.2 24C18 25.3 10 25.2 4.3 24.3C2.9 18 3.2 9.4 5.4 3.6Z",
  lineWidth: 2.6,
  /** Eight of them, round: the line is 79.4 long, so they meet evenly. */
  dashes: "3.9 6.03",
  tick: "M8 14.6L12.8 20L23.6 6.4",
  tickWidth: 3.8,
} as const;
