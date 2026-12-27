import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EMPTY_PLACES } from "@repo/validation";
import { describe, expect, it, vi } from "vitest";
import { Button } from "@repo/ui/web/button";
import { EmptyPlace, NothingFound } from "./empty-place";
import { Pane, PaneBody } from "./pane";
import { PaneHeader } from "./pane-header";

/**
 * An empty place (#9088): its line, a button and a + only for someone who can
 * add, and one main button on the page.
 */
const { photos, tags } = EMPTY_PLACES;

/** The +'s disc: the only filled gold circle a picture draws. */
const plus = (root: HTMLElement) =>
  root.querySelectorAll('svg[viewBox="0 0 280 200"] g circle + path').length;
const picture = (root: HTMLElement) =>
  root.querySelector<HTMLElement>('button[aria-hidden="true"]');

describe("EmptyPlace", () => {
  it("adds from the button and from the picture", async () => {
    const add = vi.fn();
    const { container } = render(<EmptyPlace place="photos" onAdd={add} />);
    expect(screen.getByText(photos.line)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: photos.add }));
    await userEvent.click(picture(container)!);
    // Never with the press itself, which a page would take for its day.
    expect(add.mock.calls).toEqual([[], []]);
  });

  it("keeps the picture out of the keyboard's way and a screen reader's", () => {
    const { container } = render(<EmptyPlace place="photos" onAdd={vi.fn()} />);
    expect(picture(container)).toHaveAttribute("tabindex", "-1");
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("offers nothing, and draws no +, to someone who can't add", () => {
    const { container, rerender } = render(<EmptyPlace place="photos" />);
    expect(screen.getByText(photos.line)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(picture(container)).toBeNull();
    const without = plus(container);
    rerender(<EmptyPlace place="photos" onAdd={vi.fn()} />);
    expect(plus(container)).toBe(without + 1);
  });

  it("greys the button while it can't be pressed, and stills the picture", () => {
    const { container } = render(
      <EmptyPlace place="photos" onAdd={vi.fn()} unmet="Your plan is Late" />,
    );
    expect(screen.getByRole("button", { name: photos.add })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(picture(container)).toBeNull();
  });
});

describe("the page's one main button", () => {
  const page = (body: React.ReactNode) => (
    <Pane>
      <PaneHeader title="Photos" action={<Button label={photos.add} />} />
      <PaneBody>{body}</PaneBody>
    </Pane>
  );
  const buttons = () => screen.queryAllByRole("button", { name: photos.add });

  it("moves from the header to the empty place, and back with the first item", () => {
    const { rerender } = render(
      page(<EmptyPlace place="photos" onAdd={vi.fn()} />),
    );
    expect(buttons()).toHaveLength(1);
    // The header's keeps its room unseen, so nothing beside it slides.
    expect(screen.getAllByText(photos.add)).toHaveLength(2);
    rerender(page(<p>Formal</p>));
    expect(buttons()).toHaveLength(1);
  });

  it("stays in the header beside a search that found nothing", async () => {
    const clear = vi.fn();
    render(page(<NothingFound query="zebra" onClear={clear} />));
    expect(buttons()).toHaveLength(1);
    expect(screen.getByText('Nothing for "zebra"')).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(clear).toHaveBeenCalledOnce();
  });

  it("stays in the header beside a one-row place in a section", () => {
    render(page(<EmptyPlace place="tags" onAdd={vi.fn()} />));
    expect(buttons()).toHaveLength(1);
    expect(screen.getByRole("button", { name: tags.add })).toBeInTheDocument();
  });
});
