import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { ASK_ATTACH_COPY, PHOTOS_COPY } from "@repo/validation";
import { AskQuestionPhotos } from "./ask-attach";

it("opens a question's photo large over the page, and gives the focus back to it", async () => {
  const photos = ["one", "two"].map((name) => ({
    url: `https://signed.test/${name}`,
    path: name,
  }));
  render(<AskQuestionPhotos photos={photos} />);
  const pressed = screen.getAllByRole("button", {
    name: ASK_ATTACH_COPY.photoName,
  })[1]!;
  await userEvent.click(pressed);
  const viewer = await screen.findByRole("dialog");
  expect(within(viewer).getByRole("img")).toHaveAttribute(
    "src",
    photos[1]!.url,
  );
  expect(
    within(viewer).getByRole("button", { name: PHOTOS_COPY.download }),
  ).toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(pressed).toHaveFocus());
});
