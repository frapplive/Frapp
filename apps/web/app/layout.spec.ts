import { expect, it, vi } from "vitest";

vi.mock("next/font/local", () => ({ default: () => ({ variable: "" }) }));
vi.mock("./current-app-root", () => ({ CurrentAppRoot: () => null }));

import { metadata } from "./layout";

it("asks the browser to make no email links of its own (#9091)", () => {
  expect(metadata.formatDetection).toEqual({ email: false });
});
