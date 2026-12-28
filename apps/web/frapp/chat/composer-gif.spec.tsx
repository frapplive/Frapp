import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { waitingGifStates } from "@repo/ui/states/waiting-picture";
import { COMPOSER_CARD_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { afterEach, expect, it, vi } from "vitest";

// The member's Play GIFs automatically switch (`user_settings.autoplay_gifs`).
const settings = vi.hoisted(() => ({ autoplay: true }));
vi.mock("@repo/hooks", () => ({ useAutoplayGifs: () => settings.autoplay }));

import { ComposerGif } from "./composer-gif";

afterEach(cleanup);

const waiting = () => {
  const { card, picture, sending } = waitingGifStates["a GIF"]!;
  render(
    <ComposerGif
      under="words"
      popKey="1"
      {...{ card, picture, sending }}
      picking={false}
      onChange={vi.fn()}
      onRemove={vi.fn()}
    />,
  );
  return screen.getByRole("button", { name: COMPOSER_CARD_WORDS.changeGif });
};

it("plays while it waits, with no mark", () => {
  settings.autoplay = true;
  const gif = waiting();
  expect(gif.querySelector("img")).not.toBeNull();
  expect(gif).not.toHaveTextContent(MESSAGE_WORDS.gifBadge);
});

it("holds still under its mark with Play GIFs automatically off, playing while pointed at or focused", () => {
  settings.autoplay = false;
  const gif = waiting();
  const isStill = () => {
    expect(gif.querySelector("img")).toBeNull();
    expect(gif).toHaveTextContent(MESSAGE_WORDS.gifBadge);
  };
  const plays = () => {
    expect(gif.querySelector("img")).not.toBeNull();
    expect(gif).not.toHaveTextContent(MESSAGE_WORDS.gifBadge);
  };
  isStill();
  fireEvent.pointerEnter(gif);
  plays();
  fireEvent.pointerLeave(gif);
  isStill();
  fireEvent.focus(gif);
  plays();
});
