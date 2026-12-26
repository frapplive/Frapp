/*
 * The houses on either bank of the river, street by street. Each street is
 * listed from the river outwards and starts over once it runs out.
 */

/**
 * One house: how wide and how tall it is, how light its bricks are, its roof,
 * its windows floor by floor from the top (`w` has its light on), and which
 * end its chimney is at.
 */
type House = readonly [
  width: number,
  height: number,
  brick: 0 | 1 | 2,
  roof: "flat" | "gable",
  windows: string,
  chimney?: "left" | "right",
];

export type Street = {
  bank: "left" | "right";
  /** How far from the middle of the river its first house is, and how far below the horizon it stands. */
  edge: number;
  ground: number;
  /** How far it goes, when it stops before the edge of the picture. */
  length?: number;
  paint: string;
  houses: readonly House[];
};

export const STREETS = {
  farLeft: {
    bank: "left",
    edge: -147,
    ground: 44,
    length: 613,
    paint: "#6a4066",
    houses: [
      [22, 40, 0, "gable", ".. .. .. ww", "right"],
      [22, 33, 2, "flat", "w. ww ..", "left"],
      [20, 40, 2, "gable", "ww .. .w w. ..", "left"],
      [21, 31, 1, "gable", ".w .. w. w."],
      [29, 42, 2, "gable", ".ww ..w ..w"],
      [27, 25, 1, "flat", "www w.w", "left"],
      [26, 25, 0, "flat", "w.. .ww"],
      [33, 34, 2, "flat", "..w ..w", "right"],
      [30, 22, 1, "flat", "..w .w.", "right"],
      [26, 27, 2, "flat", "... ww."],
      [29, 41, 2, "gable", "w.. .ww ...", "right"],
      [26, 37, 1, "flat", "..w w.w ..w"],
      [32, 30, 2, "flat", ".w. ww.", "left"],
      [32, 24, 2, "flat", ".w. ..."],
      [31, 44, 1, "gable", "... ... w.."],
      [32, 46, 2, "gable", "www ... w.."],
      [24, 26, 2, "flat", "w. ww w.", "left"],
      [27, 36, 2, "flat", ".ww ..w ...", "left"],
      [32, 27, 1, "gable", "w.w w.w"],
      [22, 28, 0, "flat", "w. .w .w"],
      [20, 36, 0, "flat", ".. ww .. .w", "left"],
      [21, 27, 0, "flat", ".w ww ww", "right"],
      [26, 35, 2, "gable", ".w. ..w ww."],
    ],
  },
  farRight: {
    bank: "right",
    edge: 165,
    ground: 44,
    length: 735,
    paint: "#6a4066",
    houses: [
      [27, 34, 2, "flat", "... .ww ..w", "right"],
      [33, 38, 2, "flat", "... ... ..."],
      [28, 32, 2, "flat", "ww. .ww w..", "right"],
      [21, 32, 0, "gable", ".. .. ww ..", "right"],
      [28, 41, 2, "gable", ".ww w.w ...", "left"],
      [26, 34, 0, "flat", "... ..w ww."],
      [20, 30, 0, "flat", ".. ww .w", "right"],
      [31, 35, 1, "gable", ".ww ww. .ww", "right"],
      [27, 21, 1, "gable", "ww. w.."],
      [26, 37, 0, "gable", "..w w.w .w.", "right"],
      [31, 37, 1, "flat", "... ..w .ww", "left"],
      [32, 38, 1, "gable", ".w. ... w.w", "left"],
    ],
  },
  middleLeft: {
    bank: "left",
    edge: -236,
    ground: 128,
    paint: "#4c3054",
    houses: [
      [46, 89, 2, "gable", ".ww .ww w.. .w.", "left"],
      [45, 64, 2, "flat", ".w. .ww www", "right"],
      [55, 55, 2, "gable", ".w. .w.", "right"],
      [48, 72, 1, "flat", ".w. w.w ww.", "right"],
      [39, 59, 0, "flat", ".w ww .w ww"],
      [50, 48, 1, "gable", ".w. ...", "left"],
      [40, 78, 0, "flat", "w. ww .. .."],
      [41, 47, 0, "gable", "ww ww w.", "left"],
      [49, 71, 1, "flat", "www ... ww."],
      [42, 78, 1, "gable", ".w w. w. ..", "left"],
      [46, 58, 2, "gable", "w.. ww. w.w"],
      [54, 86, 1, "gable", "w.. .ww ... w..", "right"],
      [51, 58, 1, "flat", "w.w .ww www", "right"],
      [38, 66, 1, "flat", "ww .. .. ww"],
      [57, 71, 2, "flat", "... .ww ww."],
      [54, 88, 2, "flat", "... .w. ..w w.."],
      [42, 55, 2, "flat", "ww w. .w", "left"],
    ],
  },
  middleRight: {
    bank: "right",
    edge: 246,
    ground: 128,
    paint: "#4c3054",
    houses: [
      [53, 49, 0, "gable", "w.. ...", "right"],
      [42, 46, 1, "gable", "w. w. w."],
      [49, 76, 2, "flat", "w.w .ww .ww ..w"],
      [58, 44, 1, "flat", "... www"],
      [45, 80, 2, "gable", ".w. www ... ..."],
      [47, 43, 0, "flat", "ww. ww."],
      [57, 59, 1, "flat", ".w. ..."],
      [44, 59, 0, "gable", "ww. w.w ...", "left"],
    ],
  },
  nearLeft: {
    bank: "left",
    edge: -296,
    ground: 232,
    paint: "#3a2646",
    houses: [
      [70, 78, 0, "flat", ".ww www .w. ww.", "left"],
      [80, 90, 1, "flat", ".w. .w. .ww w..", "right"],
      [84, 76, 1, "flat", "... .w. ww.", "left"],
      [77, 102, 0, "gable", "... .ww .w. ..."],
      [85, 107, 1, "flat", "w.w ... w.. ...", "left"],
      [68, 88, 2, "flat", "... w.. w.. w.w", "left"],
      [72, 107, 1, "gable", "... .w. ..w www ..w", "right"],
      [73, 81, 2, "gable", "w.. w.w ..w ww.", "right"],
      [63, 93, 1, "gable", ".. w. .w .. w."],
      [86, 98, 1, "gable", "ww. .w. .w. w.w", "right"],
    ],
  },
  nearRight: {
    bank: "right",
    edge: 366,
    ground: 232,
    paint: "#3a2646",
    houses: [
      [75, 93, 2, "gable", "... .ww ... w.w", "right"],
      [80, 76, 0, "gable", ".ww ..w w..", "left"],
      [64, 92, 1, "gable", "w. .. .w .w w.", "right"],
      [62, 78, 0, "flat", "w. w. ww .w", "left"],
    ],
  },
} as const satisfies Record<string, Street>;
