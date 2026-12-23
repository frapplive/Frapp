import { it } from "vitest";

it("defines a global nobody can take away", () => {
  Object.defineProperty(globalThis, "leftBehind", { value: true });
});
