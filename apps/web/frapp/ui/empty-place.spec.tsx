import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EMPTY_PLACES } from "@repo/validation";
import { describe, expect, it, vi } from "vitest";
import { Button } from "@repo/ui/web/button";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import { Pane, PaneBody } from "./pane";
import { PaneHeader } from "./pane-header";

/** A page draws one main button, the header's or the empty place's (#9088). */
const { photos, tags } = EMPTY_PLACES;

describe("the page's one main button", () => {
  const page = (body: React.ReactNode, views?: React.ReactNode) => (
    <Pane>
      <PaneHeader
        title="Photos"
        views={views}
        action={<Button label={photos.add} />}
      />
      <PaneBody>{body}</PaneBody>
    </Pane>
  );
  const buttons = () => screen.queryAllByRole("button", { name: photos.add });

  it("moves from the header to the empty place, and back with the first item", () => {
    const { rerender } = render(
      page(<EmptyPlace place="photos" onAdd={vi.fn()} />),
    );
    expect(buttons()).toHaveLength(1);
    // It leaves no gap at the header's end, where a symbol beside it moves up.
    expect(screen.getAllByText(photos.add)).toHaveLength(1);
    rerender(page(<p>Formal</p>));
    expect(buttons()).toHaveLength(1);
  });

  it("keeps its room unseen beside the page's views, so they don't slide", () => {
    render(page(<EmptyPlace place="photos" onAdd={vi.fn()} />, <p>Views</p>));
    expect(buttons()).toHaveLength(1);
    expect(screen.getAllByText(photos.add)).toHaveLength(2);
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
