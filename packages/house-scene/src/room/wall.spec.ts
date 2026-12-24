import { expect, it } from "vitest";
import { WALL_FRAMES } from "../view";
import { FRAMES } from "./wall";

it("has a frame for each person the apps are told it has one for", () => {
  expect(FRAMES).toHaveLength(WALL_FRAMES);
});
