import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Chip } from "./chip";

afterEach(cleanup);

/**
 * A picked chip's X is drawn small inside the chip; as a target it reaches
 * the smallest control size, control-small, 32 (review checklist P7.5,
 * #6674). jsdom lays nothing out, so this reads the classes that make it:
 * a 20 box (`size-5`) with a reach 6 out on each side (`-inset-1.5`).
 */
it("a picked chip's remove button answers a pointer across the smallest control size", () => {
  render(
    <Chip label="Maya Kim" onRemove={vi.fn()} removeLabel="Remove Maya Kim" />,
  );
  const remove = screen.getByRole("button", { name: "Remove Maya Kim" });
  const classes = remove.className.split(" ");
  expect(classes).toEqual(
    expect.arrayContaining([
      "fr:relative",
      "fr:size-5",
      "fr:before:absolute",
      "fr:before:-inset-1.5",
    ]),
  );
});
