import { paint } from "../paint";
import { ellipse, fade, group, path, shade, type Art } from "../shapes";

/** A gavel coming down on its block. */
export const gavel: Art = [
  shade(52, 112, 46, 4, 0.3),
  path("M12 92V102C12 108 30 112.5 52 112.5S92 108 92 102V92Z", {
    fill: fade(paint.rust, paint.rustD, 1, 0),
  }),
  path("M13.2 97.5C15 104 31 108 52 108S89 104 90.8 97.5", {
    stroke: paint.gold,
    strokeWidth: 2.5,
  }),
  ellipse(52, 92, 40, 10.5, { fill: paint.rustP }),
  ellipse(52, 92.5, 32, 7.5, { fill: paint.rustL }),
  ellipse(50, 92.5, 21, 4.5, { fill: paint.rustD, opacity: 0.55 }),
  group(
    "translate(47 53) rotate(-24)",
    path("M12-5.5H58Q66-7 68 0 66 7 58 5.5H12Z", {
      fill: fade(paint.rustP, paint.rust),
    }),
    path("M50-5.5H55V5.5H50Z", { fill: paint.gold }),
    path("M-17-28H17Q21 0 17 28H-17Q-21 0-17-28Z", {
      fill: fade(paint.rustP, paint.rust, 1, 0),
    }),
    path("M-18.6-14H18.6V-8H-19ZM-19 9H19L18.6 15H-18.6Z", {
      fill: fade(paint.goldL, paint.goldS, 1, 0),
    }),
    path("M-20 22H20V30Q20 35 0 35T-20 30Z", {
      fill: fade(paint.rustB, paint.rust, 1, 0),
    }),
    path("M-20-31V-22Q0-17 20-22V-31Z", {
      fill: fade(paint.rustB, paint.rust, 1, 0),
    }),
    ellipse(0, -31, 20, 5.5, { fill: paint.rustP }),
    ellipse(0, -31, 12, 2.8, { fill: paint.rustL }),
  ),
  path("M15 79 5 75M22 67 14 58M89 79 99 74", {
    stroke: paint.goldM,
    strokeWidth: 3.5,
    strokeLinecap: "round",
  }),
];
